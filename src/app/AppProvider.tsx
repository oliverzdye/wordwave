import { learnerKey, rememberStudent, restoredStudent, seedLearner } from "../storage/learner";
import { rememberUnit } from "../storage/book-progress";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadCatalog, loadLexicon } from "../content/catalog";
import type { Book, Entry, Lexicon } from "../content/types";
import {
  accountDatabaseName,
  guestDatabaseName,
  openRepository,
  type Repository,
} from "../storage/repository";
import {
  readSelectionDraft,
  writeSelectionDraft,
  clearSelectionDraft,
} from "../storage/selection-draft";
import { emptySnapshot, type Snapshot } from "../storage/types";
import {
  createSupabase,
  getCurrentUser,
  onAuthChange,
  signInWithPassword,
  signUpWithPassword,
  requestPasswordReset,
  updatePassword,
  signOut as supabaseSignOut,
} from "../storage/supabase";
import { SyncEngine, type SyncStatus } from "../features/sync/sync-engine";
import {
  ParentApiError,
  checkRegisterAllowed,
  fetchParentUser,
  fetchStudents,
  readParentToken,
  saveParentToken,
  sendSignCode,
  signInWithPhone,
  signOutParent,
  verifySignCode,
  type ParentStudent,
  type ParentUser,
} from "../features/parent/parent-api";
import {
  loadParentWordBank,
  syncParentLearning,
  type ParentSyncResult,
} from "../features/parent/parent-sync";
import {
  createPlan,
  resumeTargetForBook,
  planSessions,
  dailySelection,
  extraPracticeGroups,
  sessionVisible,
  resolveLearningLexicons,
  visibleLexicons,
  type PlanOptions,
} from "../learning/plans";
import { parseLexicon } from "../content/schema";
import { isStudentLibrary, studentLibraryScope } from "../features/parent/student-library";
import { useStudentLibraries } from "../features/parent/useStudentLibraries";
import type { Attempt, Session } from "../learning/types";
import { userMessage } from "./messages";
import { createPreferenceQueue } from "../storage/preference-queue";
import { normalizeRoute, routes } from "./routes";

const defaultLexiconId = "provided:polly-level-1";

function withDefaultSelection(
  data: Snapshot,
  lexicons: Lexicon[],
  studentScope?: string,
): Snapshot {
  const selected = data.preferences.selectedBookId;
  if (selected && isStudentLibrary(selected) && (!studentScope || !selected.startsWith(studentScope))) {
    data = { ...data, preferences: { ...data.preferences, selectedBookId: null, selectedUnitId: null } };
  }
  if (data.preferences.selectedBookId) {
    const current = lexicons.find(l => l.id === selected || l.book?.id === selected);
    if (!current || current.units.some(u => u.id === data.preferences.selectedUnitId)) return data;
    // A revised course can drop a unit. Practice and the feed must fall back
    // to the same available unit without overwriting the saved selection.
    return { ...data, preferences: { ...data.preferences, selectedUnitId: current.units[0]?.id ?? null } };
  }
  const lexicon = visibleLexicons(data, lexicons).find(({ id }) => id === defaultLexiconId);
  if (!lexicon) return data;
  // A default is a fallback for this session, not a choice to sync to other devices.
  return {
    ...data,
    preferences: {
      ...data.preferences,
      selectedBookId: lexicon.id,
      selectedUnitId: lexicon.units[0]?.id ?? null,
    },
  };
}

interface State {
  repo: Repository;
  learningUserId: string | null;
  snapshot: Snapshot;
  books: Book[];
  lexicons: Lexicon[];
  route: string;
  error: string;
  durable: boolean;
  bookIssues: Record<string, string>;
  loadingBooks: Record<string, boolean>;
  studentLibraries: ReturnType<typeof useStudentLibraries>;
  retryBook: (book: Book) => Promise<void>;
  go: (route: string) => void;
  libraryOpen: boolean;
  openLibrary: () => void;
  closeLibrary: () => void;
  setError: (error: string) => void;
  refresh: () => Promise<void>;
  persist: (session: Session, attempt?: Attempt) => Promise<void>;
  preferences: (value: Partial<Snapshot["preferences"]>) => Promise<void>;
  start: (
    groups: { lexicon: Lexicon; entries: Entry[] }[],
    options?: PlanOptions,
  ) => Promise<void>;
  nextRound: () => Promise<void>;
  startDaily: (options?: { resume?: boolean }) => Promise<void>;
  startUnitPractice: () => Promise<void>;
  startExtraPractice: () => Promise<void>;
  resume: () => Promise<void>;
  /** 当前词库（全局唯一来源）：刷词、练习、复习、收藏分组都跟随它。 */
  currentLexicon: Lexicon | null;
  /** 当前单元 ID（属于 currentLexicon）。 */
  currentUnitId: string | null;
  /** 切换当前词库/单元的唯一入口。 */
  selectBook: (lexiconId: string, unitId?: string | null) => Promise<void>;
  favorites: string[];
  toggleFavorite: (entryId: string) => Promise<void>;
  startFavoritesPractice: (entryIds?: string[]) => Promise<void>;
  /** 把探索发现的词写入「探索发现的词」词表。 */
  addExploredWords: (
    words: { english: string; chinese: string; context?: string }[],
  ) => Promise<void>;
  // 云端同步
  supabaseReady: boolean;
  authUser: { id: string; email: string } | null;
  lastSyncAt: string | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  passwordRecovery: boolean;
  signUp: (email: string, password: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
  // 家长端账号（文档中的 /parent 接口）
  parentUser: {
    id: number;
    nickName: string;
    phone?: string | null;
    token: string;
  } | null;
  parentStudents: ParentStudent[];
  parentStudentId: number | null;
  parentSelectStudent: (studentId: number) => Promise<void>;
  parentSyncSummary: ParentSyncResult | null;
  parentWordBank: { levels: string[]; words: number } | null;
  parentCheckRegister: () => Promise<boolean>;
  parentSendCode: (phone: string, countryCode?: number) => Promise<void>;
  parentSignIn: (
    phone: string,
    code: string,
    options?: { nickName?: string; countryCode?: number },
  ) => Promise<void>;
  parentSignOut: () => Promise<void>;
  retryParentSync: () => Promise<void>;
  parentSyncNow: () => Promise<void>;
  parentRefreshWordBank: () => Promise<void>;
}
const exploreLexiconId = "custom:explore";
function exploreEntry(
  word: { english: string; chinese: string; context?: string },
  order: number,
) {
  const english = word.english.trim();
  const context = word.context?.trim();
  return {
    id: `${exploreLexiconId}:${crypto.randomUUID()}`,
    bookId: null,
    unitId: "explore",
    order,
    english,
    chinese: word.chinese.trim(),
    ...(context ? { context } : {}),
    acceptedAnswers: [],
    casePolicy: /^[A-Z]/.test(english)
      ? ("exact" as const)
      : ("insensitive" as const),
    kind: english.includes(" ") ? ("phrase" as const) : ("word" as const),
    source: { url: "探索识词", page: null },
    audit: "draft" as const,
  };
}
async function fetchBook(book: Book) {
  let issue = "";
  try {
    const lexicon = await loadLexicon(book, (warning) => {
      issue = warning;
    });
    return { book, lexicon, issue };
  } catch (error) {
    return {
      book,
      lexicon: undefined,
      issue: userMessage(error, "词表暂时打不开，请联网后重试。"),
    };
  }
}
async function parentProfile(token: string) {
  const user = await fetchParentUser(token);
  const students = await fetchStudents(token).catch((error) => {
    if (error instanceof ParentApiError && error.code === 401) throw error;
    if (user.studentInfos?.length) return user.studentInfos;
    throw error;
  });
  return { user: { ...user, token }, students, selected: restoredStudent(user.id, students) };
}

const Context = createContext<State | null>(null);
export function useWords() {
  const state = useContext(Context);
  if (!state) throw new Error("AppProvider missing");
  return state;
}
export function AppProvider({
  children,
  repository,
  catalog,
}: {
  children: ReactNode;
  repository?: Repository;
  catalog?: Book[];
}) {
  const [repo, setRepo] = useState<Repository | null>(null),
    [snapshot, setSnapshot] = useState(emptySnapshot),
    [books, setBooks] = useState<Book[]>([]),
    [official, setOfficial] = useState<Lexicon[]>([]),
    [error, setError] = useState(""),
    [ready, setReady] = useState(false),
    [durable, setDurable] = useState(true);
  const [bookIssues, setBookIssues] = useState<Record<string, string>>({});
  const [loadingBooks, setLoadingBooks] = useState<Record<string, boolean>>({});
  const bookRequests = useRef(new Set<string>());
  const [route, setRoute] = useState(() =>
    normalizeRoute(location.hash.slice(1)),
  );
  const [libraryOpen, setLibraryOpen] = useState(false);
  const starting = useRef(false);
  const pendingPreferences = useRef(
    new Map<string, Partial<Snapshot["preferences"]>>(),
  );
  const preferenceQueue = useRef(createPreferenceQueue());
  const refreshSequence = useRef(0);
  // Supabase 同步相关状态
  const supabaseRef = useRef<SupabaseClient | null>(null);
  const syncEngineRef = useRef<SyncEngine | null>(null);
  const identitySequence = useRef(0);
  const repositoryClose = useRef<Promise<void>>(Promise.resolve());
  const [supabaseReady, setSupabaseReady] = useState(false);
  const [authInitialized, setAuthInitialized] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [authUser, setAuthUser] = useState<{
    id: string;
    email: string;
  } | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  // 家长端账号状态
  const [parentUser, setParentUser] = useState<ParentUser & { token: string } | null>(null);
  const [parentStudents, setParentStudents] = useState<ParentStudent[]>([]);
  const [parentStudentId, setParentStudentId] = useState<number | null>(null);
  const [parentSyncSummary, setParentSyncSummary] = useState<ParentSyncResult | null>(null);
  const [parentWordBank, setParentWordBank] = useState<{
    levels: string[];
    words: number;
  } | null>(null);
  const [parentInitialized, setParentInitialized] = useState(false);
  const [openedIdentity, setOpenedIdentity] = useState<string | null>();
  const parentFailures = useRef(new Set<"progress" | "books">());
  const parentBankFor = useRef(new Set<string>());

  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [syncError, setSyncError] = useState<string | null>(null);
  useEffect(() => {
    const change = () => {
      setLibraryOpen(false);
      const raw = location.hash.slice(1);
      const next = normalizeRoute(raw);
      if (raw !== next) history.replaceState(history.state, "", "#" + next);
      setRoute(next);
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  // 旧 hash 落到新路由表后改写地址，刷新和分享链接都指向同一页。
  useEffect(() => {
    const raw = location.hash.slice(1);
    if (raw === route) return;
    history.replaceState(history.state, "", "#" + route);
  }, [route]);
  // 先恢复 Supabase 本地会话，再决定打开游客库还是账号库。
  useEffect(() => {
    let live = true;
    const client = createSupabase();
    if (!client) {
      setAuthInitialized(true);
      return () => {
        live = false;
      };
    }
    supabaseRef.current = client;
    setSupabaseReady(true);
    const unsubscribe = onAuthChange(client, (user, _session, event) => {
      if (!live) return;
      if (event === "PASSWORD_RECOVERY") {
        setPasswordRecovery(true);
        setLibraryOpen(false);
        history.replaceState(history.state, "", "#" + routes.progress);
        setRoute(routes.progress);
      }
      if (event === "SIGNED_OUT") setPasswordRecovery(false);
      setAuthUser(user ? { id: user.id, email: user.email ?? "" } : null);
      setAuthInitialized(true);
    });
    void getCurrentUser(client)
      .then((user) => {
        if (!live) return;
        setAuthUser(user ? { id: user.id, email: user.email ?? "" } : null);
        setAuthInitialized(true);
      })
      .catch((e) => {
        if (!live) return;
        const message = userMessage(e, "暂时无法恢复登录状态，请重新打开。");
        setSyncError(message);
        setError(message);
      });
    return () => {
      live = false;
      unsubscribe();
    };
  }, []);
  // 恢复家长端登录状态；token 只存本机，有效性由 user/info 校验。
  useEffect(() => {
    const token = readParentToken();
    if (!token) {
      setParentInitialized(true);
      return;
    }
    let live = true;
    void parentProfile(token)
      .then(({ user, students, selected }) => {
        if (!live) return;
        setParentUser(user);
        setParentStudents(students);
        setParentStudentId(selected);
      })
      .catch((error) => {
        if (!live) return;
        if (error instanceof ParentApiError && error.code === 401) {
          saveParentToken(null);
          setError("登录已过期，请到「我的」重新登录。");
        } else {
          setError("暂时无法恢复学员档案，请联网后重新打开。");
        }
      })
      .finally(() => {
        if (live) setParentInitialized(true);
      });
    return () => { live = false; };
  }, []);
  const identityKey = parentUser
    ? learnerKey(parentUser.id, parentStudentId)
    : (authUser?.id ?? null);
  // Do not render the previous pupil or start sync with a stale repository,
  // including the first render before the identity switch effect runs.
  const activeIdentity = ready && openedIdentity === identityKey;
  // 身份切换作废旧同步任务，关闭旧连接后再展示目标身份的数据。
  useEffect(() => {
    if (!authInitialized || !parentInitialized) return;
    let live = true;
    let opened: Repository | undefined;
    const sequence = ++identitySequence.current;
    syncEngineRef.current?.dispose();
    syncEngineRef.current = null;
    refreshSequence.current++;
    pendingPreferences.current.clear();
    preferenceQueue.current = createPreferenceQueue();
    starting.current = false;
    setReady(false);
    setLibraryOpen(false);
    parentFailures.current.clear();
    setParentSyncSummary(null);
    setParentWordBank(null);
    setRepo(null);
    setSnapshot(emptySnapshot());
    setLastSyncAt(null);
    setSyncStatus(identityKey ? "initializing" : "idle");
    setSyncError(null);
    (async () => {
      await repositoryClose.current;
      if (!live || sequence !== identitySequence.current) return;
      const r =
        repository ??
        (await openRepository(
          identityKey ? accountDatabaseName(identityKey) : guestDatabaseName(),
        ));
      opened = r;
      if (!live || sequence !== identitySequence.current) {
        if (!repository) await r.close();
        return;
      }
      if (parentUser && !repository) {
        await seedLearner(r, parentUser.id, parentStudentId);
        if (!live) return;
      }
      const pendingSelection = readSelectionDraft(identityKey);
      if (pendingSelection) {
        await r.patchPreferences(pendingSelection.patch);
        clearSelectionDraft(pendingSelection.token, identityKey);
      }
      const data = await r.read();
      if (!live || sequence !== identitySequence.current) return;
      setOpenedIdentity(identityKey);
      setRepo(r);
      setSnapshot(data);
      setDurable(r.durable);
      setReady(true);
    })().catch((e) => {
      if (live && sequence === identitySequence.current)
        setError(userMessage(e, "暂时无法打开练习本，请重新打开。"));
    });
    return () => {
      live = false;
      syncEngineRef.current?.dispose();
      if (opened && !repository) repositoryClose.current = opened.close();
    };
  }, [repository, authInitialized, parentInitialized, identityKey]);
  // 云端合并和本机写入都刷新同一份内存快照。
  useEffect(() => {
    if (!repo) return;
    return repo.subscribe(() => {
      void refresh().catch(() => {});
    });
  }, [repo]);
  useEffect(() => {
    const client = supabaseRef.current;
    if (!activeIdentity || !repo || !authUser || parentUser || !client) return;
    let live = true;
    const engine = new SyncEngine({
      client,
      repo,
      userId: authUser.id,
      onState: (next) => {
        if (!live) return;
        setSyncStatus(next.status);
        setLastSyncAt(next.lastSyncAt);
        setSyncError(next.error);
      },
    });
    syncEngineRef.current = engine;
    setLastSyncAt(engine.getState().lastSyncAt);
    engine.start();
    return () => {
      live = false;
      engine.dispose();
      if (syncEngineRef.current === engine) syncEngineRef.current = null;
    };
  }, [activeIdentity, repo, authUser?.id, parentUser?.id]);
  useEffect(() => {
    let live = true;
    (async () => {
      let list: Book[] = [];
      try {
        list = catalog ?? (await loadCatalog());
      } catch (e) {
        if (live) setError(userMessage(e, "词库暂时打不开，请联网后重试。"));
      }
      if (!live) return;
      setBooks(list);
      const pending = list.filter((b) => b.readiness === "verified");
      setLoadingBooks(Object.fromEntries(pending.map((b) => [b.id, true])));
      await Promise.all(
        pending.map(async (book) => {
          const result = await fetchBook(book);
          if (!live) return;
          if (result.lexicon)
            setOfficial((prev) => [
              ...prev.filter((l) => l.book?.id !== book.id),
              result.lexicon!,
            ]);
          setBookIssues((prev) => ({ ...prev, [book.id]: result.issue }));
          setLoadingBooks((prev) => ({ ...prev, [book.id]: false }));
        }),
      );
    })();
    return () => {
      live = false;
    };
  }, [catalog]);
  const studentAccess = useMemo(() =>
    parentUser && parentStudentId
      ? { accountId: parentUser.id, studentId: parentStudentId, token: parentUser.token }
      : null,
  [parentUser?.id, parentUser?.token, parentStudentId]);
  const studentScope = studentAccess ? studentLibraryScope(studentAccess) : undefined;
  const studentLibraries = useStudentLibraries(studentAccess);
  const { courses: studentCourses, openCourse, courseStates } = studentLibraries;
  const selectedBookId = snapshot.preferences.selectedBookId;
  const selectedCourse = studentCourses.find(({ id }) => id === selectedBookId);
  useEffect(() => {
    if (selectedCourse) void openCourse(selectedCourse).catch(() => {});
  }, [selectedCourse, openCourse]);
  useEffect(() => {
    let live = true;
    void (async () => {
      for (const course of studentCourses) {
        if (!live) break;
        if (course !== selectedCourse && snapshot.favorites.some((id) => id.startsWith(course.id + ":")))
          await openCourse(course).catch(() => {});
      }
    })();
    return () => { live = false; };
  }, [studentCourses, selectedCourse, snapshot.favorites, openCourse]);
  const lexicons = useMemo(
    () => {
      const studentLexicons = Object.values(courseStates).flatMap(({ lexicon }) => lexicon ? [lexicon] : []);
      return resolveLearningLexicons(
        snapshot,
        [...official, ...snapshot.customLexicons.filter(({ id }) => !isStudentLibrary(id)), ...studentLexicons],
        books,
      );
    },
    [official, snapshot.customLexicons, snapshot.lexiconHistory, books, courseStates],
  );
  const learningSnapshot = useMemo(() => {
    const data = withDefaultSelection(snapshot, lexicons, studentScope);
    const courseIds = new Set(studentCourses.map(({ id }) => id));
    const visibleCourse = (id: string) => !isStudentLibrary(id) || courseIds.has(id);
    return {
      ...data,
      lexiconHistory: data.lexiconHistory.filter(({ id }) => visibleCourse(id)),
      attempts: data.attempts.filter(({ lexiconId }) => visibleCourse(lexiconId)),
      favorites: data.favorites.filter((id) => visibleCourse(id.split(":").slice(0, 2).join(":"))),
    };
  }, [snapshot, lexicons, studentScope, studentCourses]);
  const currentLexicon = useMemo(() => {
    const selectedId = learningSnapshot.preferences.selectedBookId;
    if (!selectedId) return null;
    const visible = visibleLexicons(learningSnapshot, lexicons);
    return (
      visible.find((l) => l.id === selectedId) ??
      visible.find((l) => l.book?.id === selectedId) ??
      null
    );
  }, [learningSnapshot, lexicons]);
  const currentUnitId = useMemo(() => {
    if (!currentLexicon) return null;
    const wanted = learningSnapshot.preferences.selectedUnitId;
    return currentLexicon.units.some((u) => u.id === wanted)
      ? wanted
      : (currentLexicon.units[0]?.id ?? null);
  }, [currentLexicon, learningSnapshot.preferences.selectedUnitId]);
  const favorites = learningSnapshot.favorites;
  /** 切换当前词库/单元：全应用唯一的选书写入口。 */
  async function selectBook(lexiconId: string, unitId?: string | null) {
    const lexicon = lexicons.find((l) => l.id === lexiconId);
    if (!lexicon) return;
    const selectedId = snapshot.preferences.selectedBookId;
    // 重选同一本词库时保留已选单元，避免「打开词表」把单元重置回第一单元。
    const existing =
      selectedId === lexicon.id || selectedId === lexicon.book?.id
        ? snapshot.preferences.selectedUnitId
        : null;
    const nextUnit =
      unitId && lexicon.units.some((u) => u.id === unitId)
        ? unitId
        : existing && lexicon.units.some((u) => u.id === existing)
          ? existing
          : (lexicon.units[0]?.id ?? null);
    const grade = (lexicon.book as { grade?: number } | null)?.grade;
    await preferences({
      selectedBookId: lexicon.id,
      selectedUnitId: nextUnit,
      ...(grade ? { selectedGrade: grade } : {}),
      selectionUpdatedAt: new Date().toISOString(),
    });
    const userId = identityKey;
    if (currentLexicon && currentUnitId && currentLexicon.id !== lexicon.id)
      rememberUnit(userId, currentLexicon.id, currentUnitId);
    if (nextUnit) rememberUnit(userId, lexicon.id, nextUnit);
  }
  async function toggleFavorite(entryId: string) {
    if (!repo) return;
    const next = snapshot.favorites.includes(entryId)
      ? snapshot.favorites.filter((id) => id !== entryId)
      : [...snapshot.favorites, entryId];
    setSnapshot((data) => ({ ...data, favorites: next }));
    try {
      await repo.setFavorite(entryId, next.includes(entryId));
    } catch (e) {
      setError(userMessage(e, "收藏未保存，请重试。"));
      throw e;
    } finally {
      await refresh();
    }
  }
  async function startFavoritesPractice(entryIds?: string[]) {
    const ids = new Set(entryIds ?? favorites);
    if (!ids.size) return;
    const groups = visibleLexicons(snapshot, lexicons)
      .map((lexicon) => ({
        lexicon,
        entries: lexicon.entries.filter((e) => ids.has(e.id)),
      }))
      .filter((group) => group.entries.length);
    if (!groups.length) {
      setError("收藏的词暂时不在可用的词表里。");
      return;
    }
    await start(groups, { kind: "review", title: "收藏的词" });
  }
  async function addExploredWords(
    words: { english: string; chinese: string; context?: string }[],
  ) {
    if (!repo || !words.length) return;
    const existing = snapshot.customLexicons.find(
      (l) => l.id === exploreLexiconId,
    );
    if (!existing) {
      await run(() =>
        repo.importLexicon(
          parseLexicon({
            schemaVersion: 1,
            id: exploreLexiconId,
            origin: "custom",
            contentVersion: String(Date.now()),
            title: "探索发现的词",
            book: null,
            units: [{ id: "explore", title: "探索发现的词", order: 1 }],
            entries: words.map((word, i) => exploreEntry(word, i + 1)),
          }),
        ),
      );
      return;
    }
    const seen = new Set(
      existing.entries.map((e) => e.english.trim().toLowerCase()),
    );
    const fresh = words.filter(
      (w) => !seen.has(w.english.trim().toLowerCase()),
    );
    if (!fresh.length) return;
    await run(() =>
      repo.updateLexicon(
        parseLexicon({
          ...existing,
          contentVersion: String(Date.now()),
          entries: [
            ...existing.entries,
            ...fresh.map((word, i) =>
              exploreEntry(word, existing.entries.length + i + 1),
            ),
          ],
        }),
        existing.contentVersion,
      ),
    );
  }
  // 一次性迁移：旧版刷词选书与收藏只在 localStorage，现统一进快照（可备份、可同步）。
  // 只有迁移成功才删除旧值；词表还没加载完时保留旧值，等下一轮再试。
  const migratedFor = useRef<Repository | null>(null);
  useEffect(() => {
    if (!activeIdentity || identityKey || !repo || migratedFor.current === repo) return;
    void (async () => {
      try {
        const legacyBook = localStorage.getItem("wordtide:feed-book");
        const legacyFavorites = localStorage.getItem("wordtide:feed-favorites");
        if (!legacyBook && !legacyFavorites) {
          migratedFor.current = repo;
          return;
        }
        const data = await repo.read();
        let pendingBook = false;
        if (!data.preferences.selectedBookId && legacyBook) {
          const lexicon =
            lexicons.find((l) => l.book?.id === legacyBook) ??
            lexicons.find((l) => l.id === legacyBook);
          if (lexicon)
            await repo.patchPreferences({
              selectedBookId: lexicon.id,
              selectedUnitId: lexicon.units[0]?.id ?? null,
              selectionUpdatedAt: new Date().toISOString(),
            });
          else pendingBook = true;
        }
        if (!data.favorites.length && legacyFavorites) {
          const parsed: unknown = JSON.parse(legacyFavorites);
          if (Array.isArray(parsed))
            await repo.saveFavorites(
              parsed.filter((x): x is string => typeof x === "string"),
            );
        }
        if (pendingBook) return;
        localStorage.removeItem("wordtide:feed-book");
        localStorage.removeItem("wordtide:feed-favorites");
        migratedFor.current = repo;
        await refresh();
      } catch {
        /* 迁移失败不影响继续使用；旧值保留在 localStorage 等待下次重试。 */
      }
    })();
  }, [activeIdentity, identityKey, repo, lexicons]);
  function go(next: string) {
    if (currentSequence !== identitySequence.current) return;
    setLibraryOpen(false);
    const target = normalizeRoute(next);
    location.hash = target;
    setRoute(target);
  }
  async function retryBook(book: Book) {
    if (bookRequests.current.has(book.id)) return;
    bookRequests.current.add(book.id);
    setLoadingBooks((prev) => ({ ...prev, [book.id]: true }));
    const result = await fetchBook(book);
    if (result.lexicon)
      setOfficial((prev) => [
        ...prev.filter((l) => l.book?.id !== book.id),
        result.lexicon!,
      ]);
    setBookIssues((prev) => ({ ...prev, [book.id]: result.issue }));
    bookRequests.current.delete(book.id);
    setLoadingBooks((prev) => ({ ...prev, [book.id]: false }));
  }
  const currentSequence = identitySequence.current;
  async function refresh() {
    if (!repo || identitySequence.current !== currentSequence) return;
    const sequence = ++refreshSequence.current;
    const data = await repo.read();
    if (sequence !== refreshSequence.current || identitySequence.current !== currentSequence) return;
    for (const patch of pendingPreferences.current.values())
      Object.assign(data.preferences, patch);
    setSnapshot(data);
    setDurable(repo.durable);
  }
  async function signUp(email: string, password: string) {
    const client = supabaseRef.current;
    if (!client) throw new Error("尚未配置 Supabase，无法注册。");
    setSyncError(null);
    try {
      const user = await signUpWithPassword(client, email, password);
      setAuthUser({ id: user.id, email: user.email ?? "" });
    } catch (e) {
      setSyncError(userMessage(e, "注册失败，请稍后重试。"));
      throw e;
    }
  }
  async function signIn(email: string, password: string) {
    const client = supabaseRef.current;
    if (!client) throw new Error("尚未配置 Supabase，无法登录。");
    setSyncError(null);
    try {
      const user = await signInWithPassword(client, email, password);
      setAuthUser({ id: user.id, email: user.email ?? "" });
    } catch (e) {
      setSyncError(userMessage(e, "登录失败，请稍后重试。"));
      throw e;
    }
  }
  async function resetPassword(email: string) {
    const client = supabaseRef.current;
    if (!client) throw new Error("尚未配置 Supabase，无法重设密码。");
    setSyncError(null);
    try {
      await requestPasswordReset(client, email);
    } catch (e) {
      setSyncError(userMessage(e, "重设邮件暂时发送失败，请稍后重试。"));
      throw e;
    }
  }
  async function updatePasswordHandler(password: string) {
    const client = supabaseRef.current;
    if (!client) throw new Error("尚未配置 Supabase，无法重设密码。");
    setSyncError(null);
    try {
      await updatePassword(client, password);
      setPasswordRecovery(false);
    } catch (e) {
      setSyncError(userMessage(e, "密码重设失败，请重试。"));
      throw e;
    }
  }
  async function signOut() {
    const client = supabaseRef.current;
    if (!client) return;
    setSyncError(null);
    try {
      await supabaseSignOut(client);
      syncEngineRef.current?.dispose();
      syncEngineRef.current = null;
      setPasswordRecovery(false);
      setAuthUser(null);
    } catch (e) {
      setSyncError(userMessage(e, "退出失败，请稍后重试。"));
      throw e;
    }
  }
  async function syncNow() {
    const engine = syncEngineRef.current;
    if (!engine) throw new Error("当前没有可同步的账号。");
    setSyncError(null);
    try {
      await engine.syncNow();
    } catch (e) {
      setSyncError(userMessage(e, "同步失败，请稍后重试。"));
      throw e;
    }
  }

  const parentCheckRegister = useCallback(() => checkRegisterAllowed(), []);

  async function parentSendCode(phone: string, countryCode = 86) {
    await sendSignCode(phone, countryCode);
  }

  async function parentSignIn(
    phone: string,
    code: string,
    options: { nickName?: string; countryCode?: number } = {},
  ) {
    const session = await signInWithPhone({ phone, code, ...options });
    const { user, students, selected } = await parentProfile(session.token);
    saveParentToken(session.token);
    setParentUser(user);
    setParentStudents(students);
    setParentStudentId(selected);
    setSyncStatus("initializing");
  }

  async function parentSelectStudent(studentId: number) {
    if (!parentUser) throw new Error("请先登录用户账号。");
    if (!parentStudents.some((student) => student.id === studentId))
      throw new Error("该学员不属于当前账号。");
    rememberStudent(parentUser.id, studentId);
    setParentStudentId(studentId);
  }

  async function parentSignOut() {
    if (parentUser) void signOutParent(parentUser.token);
    saveParentToken(null);
    setParentUser(null);
    setParentStudents([]);
    setParentStudentId(null);
    setParentSyncSummary(null);
    setParentWordBank(null);
    setSyncStatus("idle");
    parentFailures.current.clear();
    parentBankFor.current.clear();
  }

  async function parentSyncNow() {
    if (!parentUser || !repo) throw new Error("请先登录用户账号。");
    const studentId = parentStudentId;
    if (!studentId) throw new Error("该账号还没有关联学员。");
    const result = await syncParentLearning(repo, parentUser.token, studentId);
    if (identitySequence.current !== currentSequence) return;
    setParentSyncSummary(result);
    setSyncStatus("synced");
    await refresh();
  }

  async function parentRefreshWordBank() {
    if (!parentUser || !repo) throw new Error("请先登录用户账号。");
    const result = await loadParentWordBank(repo, parentUser.token, official);
    if (identitySequence.current !== currentSequence) return;
    setParentWordBank(result);
    await refresh();
  }

  async function syncParentPart(part: "progress" | "books") {
    try {
      await (part === "progress" ? parentSyncNow() : parentRefreshWordBank());
      if (identitySequence.current !== currentSequence) return;
      parentFailures.current.delete(part);
      if (!parentFailures.current.size) setSyncError(null);
    } catch (e) {
      if (identitySequence.current !== currentSequence) return;
      parentFailures.current.add(part);
      setSyncStatus("error");
      setSyncError(userMessage(e, part === "progress"
        ? "学习数据同步失败，请联网后重试。"
        : "词库更新失败，请联网后重试。"));
    }
  }
  async function retryParentSync() {
    await Promise.all([...parentFailures.current].map(syncParentPart));
  }

  // Switching students opens a new repository. Start each sync only when the
  // matching repository is ready, never inside the selection handler as well.
  useEffect(() => {
    if (!activeIdentity || !repo || !parentUser || !parentStudentId) return;
    void syncParentPart("progress");
  }, [activeIdentity, repo, identityKey]);

  const loadingCatalog = Object.values(loadingBooks).some(Boolean);
  useEffect(() => {
    if (!activeIdentity || !repo || !parentUser || !official.length || loadingCatalog) return;
    const key = identityKey!;
    if (parentBankFor.current.has(key)) return;
    parentBankFor.current.add(key);
    void syncParentPart("books");
    return () => { parentBankFor.current.delete(key); };
  }, [activeIdentity, repo, identityKey, loadingCatalog, official.length]);

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(userMessage(e, "操作未完成，请重试。"));
      throw e;
    }
  }
  async function preferences(value: Partial<Snapshot["preferences"]>) {
    if (!repo) return;
    const journal = writeSelectionDraft(value, identityKey);
    const token = crypto.randomUUID();
    pendingPreferences.current.set(token, value);
    setSnapshot((data) => ({
      ...data,
      preferences: { ...data.preferences, ...value },
    }));
    await preferenceQueue.current(async () => {
      try {
        await repo.patchPreferences(value);
        if (journal) clearSelectionDraft(journal, identityKey);
      } catch (e) {
        setError(userMessage(e, "设置未保存，请重试。"));
        throw e;
      } finally {
        pendingPreferences.current.delete(token);
        await refresh();
      }
    });
  }
  async function start(
    groups: { lexicon: Lexicon; entries: Entry[] }[],
    options?: PlanOptions,
  ) {
    if (!repo || starting.current) return;
    starting.current = true;
    try {
      const data = await repo.read();
      const { plan, sessions } = createPlan(
        groups,
        data.preferences,
        options ?? {
          kind: "course",
          title: groups[0]?.lexicon.title ?? "单词练习",
        },
      );
      if (!sessions.length) {
        setError("还没选中单词，请先勾选要练习的类别。");
        return;
      }
      await run(() =>
        repo.savePlan(
          plan,
          sessions,
          groups.map((g) => g.lexicon),
        ),
      );
      go("practice");
    } finally {
      starting.current = false;
    }
  }
  async function startDaily(options: { resume?: boolean } = {}) {
    if (!repo) return;
    const data = withDefaultSelection(await repo.read(), lexicons, studentScope);
    if (options.resume !== false) {
      const target = resumeTargetForBook(
        data,
        lexicons,
        data.preferences.selectedBookId,
      );
      if (target) return resume();
    }
    const selection = dailySelection(data, lexicons);
    if (selection.unavailableReviewCount) {
      setError("复习词表还没准备好，请到词库中重新加载后继续。");
      go("today");
      return;
    }
    if (!selection.groups.length) {
      go("today");
      return;
    }
    await start(selection.groups, { kind: "daily", title: "今天的练习" });
  }
  async function startSelectedUnit(title: string) {
    if (!repo) return;
    const data = withDefaultSelection(await repo.read(), lexicons, studentScope);
    const groups = extraPracticeGroups(data, lexicons);
    if (!groups.length) {
      setError("这个单元暂时没有可练的词，可以换一个单元试试。");
      go("today");
      return;
    }
    await start(groups, {
      kind: "course",
      title,
    });
  }
  async function startUnitPractice() {
    await startSelectedUnit("单元练习");
  }
  async function startExtraPractice() {
    await startSelectedUnit("继续练习");
  }
  async function activate(planId: string) {
    if (!repo) return;
    const data = await repo.read();
    const plan = data.plans.find((p) => p.id === planId);
    if (!plan) return;
    const rounds = planSessions(data, plan).filter((s) =>
      sessionVisible(data, s),
    );
    const session = rounds.find((s) => s.phase !== "finished") ?? rounds.at(-1);
    if (!session) return;
    await preferences({
      activePlanId: plan.id,
      activeSessionId: session.id,
      pendingRoundIds: rounds
        .filter((s) => s.phase !== "finished" && s.id !== session.id)
        .map((s) => s.id),
    });
    go("practice");
  }
  async function resume() {
    if (!repo) return;
    const data = withDefaultSelection(await repo.read(), lexicons, studentScope);
    const target = resumeTargetForBook(
      data,
      lexicons,
      data.preferences.selectedBookId,
    );
    if (!target) return;
    if (target.plan) return activate(target.plan.id);
    const sessions = [
      target.session,
      ...data.preferences.pendingRoundIds.flatMap(
        (id) =>
          data.sessions.find(
            (s) =>
              s.id === id &&
              s.id !== target.session.id &&
              s.phase !== "finished",
          ) ?? [],
      ),
    ];
    const plan = {
      id: crypto.randomUUID(),
      title: "继续练习",
      kind: "course" as const,
      createdDate: new Date().toLocaleDateString("sv-SE"),
      roundIds: sessions.map((s) => s.id),
    };
    await run(() =>
      repo.savePlan(
        plan,
        sessions,
        lexicons.filter((l) => sessions.some((s) => s.lexiconId === l.id)),
      ),
    );
    go("practice");
  }
  async function nextRound() {
    if (!repo) return;
    const data = await repo.read();
    const plan = data.plans.find((p) => p.id === data.preferences.activePlanId);
    if (plan) {
      if (
        planSessions(data, plan).some(
          (s) => s.phase !== "finished" && sessionVisible(data, s),
        )
      )
        return activate(plan.id);
      if (plan.parentPlanId) return activate(plan.parentPlanId);
      go("today");
      return;
    }
    return resume();
  }
  if (!activeIdentity || !repo)
    return (
      <main className="loading">
        <span className="brand-mark">w/</span>
        <p role="status">{error || "正在打开你的练习本…"}</p>
        {error && <button onClick={() => location.reload()}>重新打开</button>}
      </main>
    );
  return (
    <Context.Provider
      value={{
        repo,
        learningUserId: identityKey,
        snapshot: learningSnapshot,
        books,
        lexicons,
        route,
        error,
        durable,
        bookIssues,
        loadingBooks,
        studentLibraries,
        retryBook,
        go,
        libraryOpen,
        openLibrary: () => setLibraryOpen(true),
        closeLibrary: () => setLibraryOpen(false),
        setError,
        refresh,
        preferences,
        start,
        nextRound,
        startDaily,
        startUnitPractice,
        startExtraPractice,
        resume,
        currentLexicon,
        currentUnitId,
        selectBook,
        favorites,
        toggleFavorite,
        startFavoritesPractice,
        addExploredWords,
        persist: (s, a) =>
          run(() => (a ? repo.saveAttempt(a, s) : repo.saveSession(s))),
        supabaseReady,
        authUser,
        lastSyncAt,
        syncStatus,
        syncError,
        passwordRecovery,
        signUp,
        signIn,
        resetPassword,
        updatePassword: updatePasswordHandler,
        signOut,
        syncNow,
        parentUser,
        parentStudents,
        parentStudentId,
        parentSelectStudent,
        parentSyncSummary,
        parentWordBank,
        parentCheckRegister,
        parentSendCode,
        parentSignIn,
        parentSignOut,
        retryParentSync,
        parentSyncNow,
        parentRefreshWordBank,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function act(promise: Promise<unknown>) {
  void promise.catch(() => {});
}
