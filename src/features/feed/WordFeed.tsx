import { feedEndpoint, feedSignal } from "./endpoint";
import { requestTimeout } from "../../app/request-timeout";
import { cursorStorageKey, readCursors } from "../../storage/book-progress";
import { Bookmark, BookOpen, Check, NotebookText, Palette, Volume2, X } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { useWords } from "../../app/AppProvider";
import { usePartOfSpeechIndex } from "../../app/usePartOfSpeech";
import { partOfSpeechFor } from "../../content/part-of-speech";
import type { Entry } from "../../content/types";
import { enableAudio } from "../../learning/success-sound";
import { preloadWord } from "../../learning/recordings";
import { playWord, stopWordAudio } from "../../learning/word-audio";
import { routes } from "../../app/routes";
import atlasImages from "./atlas-images.json";
import { AmbientArt, readFeedAppearance } from "./AmbientArt";
import { feedIllustration, IllustrationArt, usePreloadArt } from "./IllustrationArt";
import { useKnownWords } from "./useKnownWords";
import phonetics from "./phonetics.json";
import { isStudentLibrary } from "../parent/student-library";

const atlas = atlasImages as Record<string, string>;
const phoneticIndex = phonetics as Record<string, string>;

function wordPhonetic(entry: Entry) {
  const key = entry.english.trim().toLowerCase();
  return (
    entry.phonetic ||
    (Object.hasOwn(phoneticIndex, key) ? phoneticIndex[key] : undefined)
  );
}

type Example = { en: string; zh?: string };
type AtlasDetail = { ipa?: string; senses?: string[]; examples?: Example[] };
let atlasRequest: Promise<Record<string, AtlasDetail>> | undefined;
const exampleCache = new Map<string, Example[]>();

function atlasId(entry: Entry) {
  const word = entry.english.trim().toLowerCase();
  return Object.hasOwn(atlas, word) ? atlas[word] : undefined;
}

function WordDetails({
  entry,
  favorite,
  toggle,
  close,
  partOfSpeech = entry.partOfSpeech,
}: {
  entry: Entry;
  favorite: boolean;
  toggle: () => void;
  close: () => void;
  /** 来源词表没有词性时，由调用方传入跨词库补齐的结果。 */
  partOfSpeech?: string;
}) {
  const [detail, setDetail] = useState<AtlasDetail>();
  const [examples, setExamples] = useState<Example[]>([]);
  const [pending, setPending] = useState(true);
  const [failure, setFailure] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const id = atlasId(entry);
        let matched: AtlasDetail | undefined;
        if (id && !entry.context) {
          atlasRequest ??= fetch("/feed/atlas-details.json", {
            signal: requestTimeout(6000),
          })
            .then((response) => {
              if (!response.ok) throw new Error("atlas");
              return response.json();
            })
            .catch(() => {
              atlasRequest = undefined;
              return {};
            });
          matched = (await atlasRequest)[id];
        }
        if (signal.aborted) return;
        setDetail(matched);
        const senses = entry.chinese.match(/[\u4e00-\u9fff]+/g) ?? [];
        const related = senses.some((sense) =>
          matched?.senses?.[0]?.includes(sense),
        );
        const local = entry.context
          ? [{ en: entry.context, zh: entry.contextTranslation }]
          : related
            ? matched?.examples
            : undefined;
        // A course may reuse the same entry id after changing its translation.
        const cacheKey = JSON.stringify([entry.english, entry.chinese]);
        const cached = local?.length ? local : exampleCache.get(cacheKey);
        if (cached) {
          setExamples(cached);
          return;
        }

        const response = await fetch(feedEndpoint("/api/word-example"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ word: entry.english, meaning: entry.chinese }),
          signal: feedSignal(signal),
        });
        const result = await response.json();
        if (!response.ok || !Array.isArray(result.examples) || !result.examples.length)
          throw new Error("example");
        if (!signal.aborted) {
          exampleCache.set(cacheKey, result.examples);
          setExamples(result.examples);
        }
      } catch {
        if (!signal.aborted) setFailure("例句暂时无法加载。");
      } finally {
        if (!signal.aborted) setPending(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [entry, attempt]);

  return (
    <>
      <div className="feed-detail-top">
        <span>词卡详情</span>
        <button
          type="button"
          className="polly-icon"
          onClick={close}
          aria-label="关闭词卡详情"
        >
          <X size={22} />
        </button>
      </div>
      <h2 id="feed-detail-title" lang="en">
        {entry.english}
      </h2>
      <button
        aria-label="播放单词发音"
        className="secondary"
        onClick={() => void playWord(entry.english, entry.audioUrl)}
      >
        <Volume2 size={17} />
        {wordPhonetic(entry) || detail?.ipa || "播放发音"}
      </button>
      <div className="feed-detail-section">
        <h3>中文解释</h3>
        <p>
          {partOfSpeech && <small>{partOfSpeech} </small>}
          {entry.chinese}
        </p>
      </div>
      <div className="feed-detail-section">
        <h3>例句</h3>
        {pending && <p role="status">正在准备例句…</p>}
        {failure && (
          <div>
            <p role="status">{failure}</p>
            <button
              className="secondary"
              onClick={() => {
                setPending(true);
                setFailure("");
                setAttempt(attempt + 1);
              }}
            >
              重试
            </button>
          </div>
        )}
        {examples.map(({ en, zh }) => (
          <div className="feed-example" key={en}>
            <p lang="en">{en}</p>
            {zh && <p className="polly-subtitle">{zh}</p>}
            <button
              className="polly-icon"
              aria-label="播放例句"
              onClick={() => void playWord(en)}
            >
              <Volume2 size={18} />
            </button>
          </div>
        ))}
      </div>
      <div className="polly-controls">
        <button
          className="secondary"
          aria-pressed={favorite}
          onClick={toggle}
        >
          <Bookmark size={18} fill={favorite ? "currentColor" : "none"} />
          {favorite ? "已收藏" : "收藏单词"}
        </button>
      </div>
    </>
  );
}

/**
 * 刷词沿用全局选中的词库和单元。
 */
export function WordFeed({
  navigation,
  overlay,
  notices,
}: {
  navigation: ReactNode;
  overlay?: ReactNode;
  notices?: ReactNode;
}) {
  const {
    libraryOpen,
    currentLexicon,
    currentUnitId,
    snapshot,
    studentLibraries,
    favorites,
    toggleFavorite,
    learningUserId,
    books,
    retryBook,
    openLibrary,
    go,
  } = useWords();
  const selectedId = snapshot.preferences.selectedBookId;
  const studentError = selectedId && isStudentLibrary(selectedId)
    ? studentLibraries.courseStates[selectedId]?.error ?? studentLibraries.error
    : undefined;
  const studentPending = !!selectedId && isStudentLibrary(selectedId) && !studentError &&
    (studentLibraries.status === "loading" || !!studentLibraries.courseStates[selectedId]?.loading);
  const posIndex = usePartOfSpeechIndex();
  const unitEntries =
    currentLexicon?.entries.filter(
      (item) => !currentUnitId || item.unitId === currentUnitId,
    ) ?? [];
  const { ids: knownIds, setKnown } = useKnownWords(learningUserId);
  const entries = unitEntries.filter((item) => !knownIds.has(item.id));
  const storageKey = cursorStorageKey(learningUserId);
  const [cursors, setCursors] = useState(() => readCursors(storageKey));
  const persisted = useRef(cursors);
  const [appearance] = useState(readFeedAppearance);
  const [message, setMessage] = useState("");
  const savingFavorite = useRef(false);
  const [lastMarked, setUndo] = useState<{
    id: string;
    cursorKey: string;
    kind: "known" | "favorite";
  } | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const frame = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [swipeHint, setSwipeHint] = useState("");
  const lastWheel = useRef(0);
  const speechRequest = useRef(0);
  // 旧版游标按 book.id 存，新版按 lexicon.id；两边都查，避免升级后回到第一个词。
  const unitCursorKey = currentLexicon
    ? JSON.stringify([currentLexicon.id, currentUnitId])
    : "";
  const undo = lastMarked?.cursorKey === unitCursorKey ? lastMarked : null;
  function readCursor(saved: Record<string, string>) {
    if (!currentLexicon) return undefined;
    return (
      saved[unitCursorKey] ??
      saved[currentLexicon.id] ??
      (currentLexicon.book ? saved[currentLexicon.book.id] : undefined)
    );
  }
  const cursorId = readCursor(cursors);
  const position = Math.max(
    0,
    entries.findIndex((item) => item.id === cursorId),
  );
  const entry = entries[position];
  const illustrated = appearance.mode === "illustration";
  function nearbyArt(offset: number) {
    const adjacent = entries[position + offset];
    if (!illustrated || !adjacent) return;
    const art = feedIllustration(adjacent, unitEntries, unitCursorKey);
    return art.image ?? art.fallback;
  }
  usePreloadArt(nearbyArt(1));
  usePreloadArt(nearbyArt(-1));
  const ipa = entry && wordPhonetic(entry);
  const partOfSpeech = partOfSpeechFor(entry, posIndex);
  const unitTitle = currentLexicon?.units.find(
    (u) => u.id === currentUnitId,
  )?.title;
  const favorite = !!entry && favorites.includes(entry.id);

  useLayoutEffect(() => {
    const bounds = frame.current;
    const sheet = dialog.current;
    if (!detailOpen || !bounds || !sheet) return;
    if (!entry) {
      setDetailOpen(false);
      return;
    }
    const fit = () => {
      const { top, left, width, height } = bounds.getBoundingClientRect();
      sheet.style.setProperty("--frame-top", `${top}px`);
      sheet.style.setProperty("--frame-left", `${left}px`);
      sheet.style.setProperty("--frame-width", `${width}px`);
      sheet.style.setProperty("--frame-height", `${height}px`);
    };
    fit();
    sheet.showModal();
    const observer = new ResizeObserver(fit);
    observer.observe(bounds);
    window.addEventListener("resize", fit);
    window.addEventListener("scroll", fit, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
      window.removeEventListener("scroll", fit, true);
      if (sheet.open) sheet.close();
    };
  }, [detailOpen, !!entry]);

  const [tapToHear, setTapToHear] = useState(false);
  const lastCard = useRef<string | undefined>(undefined);
  const nextWord = entries[position + 1]?.english;
  const previousWord = entries[position - 1]?.english;
  useEffect(() => {
    if (!entry || libraryOpen || detailOpen) return;
    const warm = () => {
      if (!entry.audioUrl) preloadWord(entry.english);
      preloadWord(nextWord);
      preloadWord(previousWord);
    };
    warm();
    navigator.serviceWorker?.addEventListener("controllerchange", warm);
    return () => navigator.serviceWorker?.removeEventListener("controllerchange", warm);
  }, [entry?.english, entry?.audioUrl, nextWord, previousWord, libraryOpen, detailOpen]);

  useLayoutEffect(() => {
    return () => {
      speechRequest.current++;
      stopWordAudio();
    };
  }, [libraryOpen, detailOpen]);
  useLayoutEffect(() => {
    if (libraryOpen || detailOpen) return;
    if (entry?.id === lastCard.current) return;
    lastCard.current = entry?.id;
    if (entry && !document.hidden) void speak(true);
    else {
      speechRequest.current++;
      stopWordAudio();
    }
  }, [entry?.id, libraryOpen, detailOpen]);

  // A home-screen app can resume with the same card still mounted.
  useEffect(() => {
    if (!entry || libraryOpen || detailOpen) return;
    let hidden = document.hidden;
    const visibility = () => {
      if (document.hidden) {
        hidden = true;
        speechRequest.current++;
        stopWordAudio();
      } else if (hidden) {
        hidden = false;
        void speak(true);
      }
    };
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, [entry?.id, libraryOpen, detailOpen]);

  useEffect(() => {
    setMessage("");
    setUndo(null);
  }, [unitCursorKey]);

  useEffect(() => {
    if (persisted.current === cursors) return;
    try {
      // Another tab may have moved forward in a different unit.
      const latest = readCursors(storageKey);
      for (const [unit, id] of Object.entries(cursors)) {
        if (id !== persisted.current[unit]) latest[unit] = id;
      }
      localStorage.setItem(storageKey, JSON.stringify(latest));
      persisted.current = cursors;
    } catch {
      /* Browsing still works when local storage is unavailable. */
    }
  }, [cursors, storageKey]);

  function change(delta: number) {
    if (!currentLexicon || !entries.length || savingFavorite.current) return;
    setMessage("");
    setUndo(null);
    setCursors((previous) => {
      const current = Math.max(
        0,
        entries.findIndex((item) => item.id === readCursor(previous)),
      );
      const next =
        entries[Math.max(0, Math.min(entries.length - 1, current + delta))];
      return previous[unitCursorKey] === next.id
        ? previous
        : { ...previous, [unitCursorKey]: next.id };
    });
  }

  async function saveFavorite() {
    if (!entry || savingFavorite.current) return;
    setUndo(null);
    savingFavorite.current = true;
    try {
      await toggleFavorite(entry.id);
      setMessage(favorite ? "已取消收藏" : "已收藏");
    } catch {
      setMessage("收藏未保存，请重试。");
    } finally {
      savingFavorite.current = false;
    }
  }

  function markKnown() {
    if (!entry || savingFavorite.current) return;
    if (!setKnown(entry.id, true)) {
      setMessage("没有保存成功，请重试。");
      return;
    }
    const next = entries[position + 1] ?? entries[position - 1];
    if (next) setCursors((previous) => ({ ...previous, [unitCursorKey]: next.id }));
    setMessage("");
    setUndo({ id: entry.id, cursorKey: unitCursorKey, kind: "known" });
    frame.current?.querySelector<HTMLElement>(".feed-stage")?.focus();
  }

  async function markNew() {
    if (!entry || savingFavorite.current) return;
    if (!favorite) {
      savingFavorite.current = true;
      try {
        await toggleFavorite(entry.id);
      } catch {
        setMessage("生词未保存，请重试。");
        return;
      } finally {
        savingFavorite.current = false;
      }
    }
    change(position + 1 === entries.length ? -position : 1);
    setMessage(favorite ? "这个生词已在收藏中" : "生词已加入收藏");
    if (!favorite)
      setUndo({ id: entry.id, cursorKey: unitCursorKey, kind: "favorite" });
  }

  async function undoMark() {
    if (!undo || savingFavorite.current) return;
    if (undo.kind === "favorite") {
      savingFavorite.current = true;
      try {
        if (favorites.includes(undo.id)) await toggleFavorite(undo.id);
      } catch {
        setMessage("没有撤销成功，请重试。");
        return;
      } finally {
        savingFavorite.current = false;
      }
    } else if (!setKnown(undo.id, false)) {
      setMessage("没有撤销成功，请重试。");
      return;
    }
    setCursors((previous) => ({ ...previous, [undo.cursorKey]: undo.id }));
    setUndo(null);
    setMessage("已恢复到刷词。");
    frame.current?.querySelector<HTMLElement>(".feed-stage")?.focus();
  }

  async function speak(automatic = false) {
    if (!entry) return;
    const request = ++speechRequest.current;
    if (!automatic) enableAudio();
    if (!automatic && !undo) setMessage("");
    setTapToHear(false);
    const played = await playWord(entry.english, entry.audioUrl);
    if (request !== speechRequest.current) return;
    setTapToHear(!played);
    if (!automatic && !played) setMessage("暂时无法播放发音，请重试。");
  }

  const retry = () => {
    const book = books.find((b) => b.id === currentLexicon?.book?.id);
    if (book) void retryBook(book);
    else location.reload();
  };

  return (
    <main className="feed-viewport">
      <section
        ref={frame}
        className="feed-frame is-immersive"
        aria-label="WordWave 单词"
        onKeyDown={(event) => {
          if (
            libraryOpen ||
            dialog.current?.open ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey
          )
            return;
          if (
            ["ArrowDown", "ArrowUp", "PageDown", "PageUp"].includes(event.key)
          ) {
            event.preventDefault();
            change(event.key.endsWith("Down") ? 1 : -1);
          }
        }}
      >
        <div
          className={illustrated ? "feed-stage feed-stage-illustrated" : "feed-stage"}
          tabIndex={0}
          aria-label="刷词内容，按方向键切换"
          onClick={(event) => {
            if (tapToHear && !(event.target as Element).closest("button,a"))
              void speak();
          }}
          onTouchStart={(event) => {
            const touch = event.touches[0];
            setSwipeHint("");
            start.current =
              event.touches.length === 1
                ? { x: touch.clientX, y: touch.clientY }
                : null;
          }}
          onTouchMove={(event) => {
            const origin = start.current;
            if (!origin || !entry || event.touches.length !== 1) return;
            const touch = event.touches[0];
            const dx = touch.clientX - origin.x;
            const dy = touch.clientY - origin.y;
            setSwipeHint(Math.abs(dx) >= 64 && Math.abs(dx) > Math.abs(dy) * 1.5
              ? (dx < 0 ? "松手标记为会了" : favorite ? "已收藏，松手换词" : "松手收藏生词")
              : "");
          }}
          onTouchCancel={() => {
            setSwipeHint("");
            start.current = null;
          }}
          onTouchEnd={(event) => {
            enableAudio();
            setSwipeHint("");
            const origin = start.current;
            start.current = null;
            if (!origin) return;
            const touch = event.changedTouches[0];
            const dx = touch.clientX - origin.x;
            const delta = origin.y - touch.clientY;
            if (Math.abs(dx) >= 64 && Math.abs(dx) > Math.abs(delta) * 1.5) {
              if (dx < 0) markKnown();
              else void markNew();
              return;
            }
            if (
              Math.abs(delta) > 40 &&
              Math.abs(delta) > Math.abs(dx) * 1.25
            ) {
              // Commit the new card and its single layout-effect utterance
              // inside touchend, while the browser still accepts the gesture.
              flushSync(() => change(delta > 0 ? 1 : -1));
              // Prevent the swipe surface from keeping a visible focus state
              // after a rapid sequence of touch gestures.
              (event.currentTarget as HTMLElement).blur();
            }
          }}
          onWheel={(event) => {
            if (
              event.ctrlKey ||
              Math.abs(event.deltaY) < 18 ||
              Date.now() - lastWheel.current < 550
            )
              return;
            lastWheel.current = Date.now();
            change(event.deltaY > 0 ? 1 : -1);
          }}
        >
          {illustrated ? (
            <IllustrationArt
              key={"art:" + (entry?.id ?? unitCursorKey)}
              {...feedIllustration(entry, unitEntries, unitCursorKey)}
            />
          ) : (
            <AmbientArt scene={appearance.scene} />
          )}
          <header className="feed-chrome">
            <button
              type="button"
              className="feed-exit"
              onClick={openLibrary}
              aria-label="更换词库或单元"
            >
              <BookOpen size={17} strokeWidth={1.65} />
              <span>{unitTitle ?? currentLexicon?.title ?? "选词库"}</span>
            </button>
            {entry && (
              <div
                className="feed-progress"
                aria-label={`第 ${position + 1} 词，共 ${entries.length} 词`}
              >
                <span>
                  {position + 1} / {entries.length}
                </span>
                <progress
                  max={entries.length}
                  value={position + 1}
                  aria-label="单元浏览进度"
                />
              </div>
            )}
            <button
              type="button"
              className="feed-exit feed-appearance-action"
              onClick={() => go(routes.feedBackground)}
              aria-label="刷词外观"
            >
              <Palette size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
          </header>
          {entry ? (
            <article className="feed-card" key={entry.id}>
              <div className="feed-words">
                <h1 lang="en">{entry.english}</h1>
                <button
                  type="button"
                  className={tapToHear ? "feed-phonetic needs-tap" : "feed-phonetic"}
                  aria-label="播放发音"
                  aria-describedby={ipa ? "feed-card-ipa" : undefined}
                  onClick={() => void speak()}
                >
                  {ipa && (
                    <span lang="en" className="feed-ipa" id="feed-card-ipa">
                      {ipa}
                    </span>
                  )}
                  <Volume2 size={17} strokeWidth={1.65} />
                  {tapToHear && <span className="feed-audio-prompt">点一下听发音</span>}
                </button>
                <p>
                  {partOfSpeech && (
                    <span className="feed-pos">({partOfSpeech})</span>
                  )}
                  {entry.chinese}
                </p>
                <div className="feed-actions" aria-label="词卡操作">
                  <button aria-label="我会了" onClick={markKnown}>
                    <Check size={17} strokeWidth={1.75} aria-hidden="true" />
                    <span className="feed-action-tip" aria-hidden="true">我会了</span>
                  </button>
                  <button
                    aria-label="词卡详情"
                    aria-haspopup="dialog"
                    onClick={() => setDetailOpen(true)}
                  >
                    <NotebookText size={17} strokeWidth={1.65} aria-hidden="true" />
                    <span className="feed-action-tip" aria-hidden="true">详情</span>
                  </button>
                  <button
                    aria-label="收藏"
                    aria-pressed={favorite}
                    onClick={() => void saveFavorite()}
                  >
                    <Bookmark
                      size={17}
                      strokeWidth={1.65}
                      fill={favorite ? "currentColor" : "none"}
                      aria-hidden="true"
                    />
                    <span className="feed-action-tip" aria-hidden="true">
                      {favorite ? "取消收藏" : "收藏"}
                    </span>
                  </button>
                </div>
              </div>
            </article>
          ) : (
            <div className="feed-empty">
              <p>
                {unitEntries.length
                  ? "这个单元的词都会了。"
                  : currentLexicon
                    ? "这个词表暂时没有词。"
                    : studentPending
                      ? "正在加载学生端词库…"
                      : studentError ?? "还没选词库，选一个就能开始刷词。"}
              </p>
              {unitEntries.length ? (
                <button className="primary" onClick={openLibrary}>
                  换个单元
                </button>
              ) : currentLexicon ? (
                <button className="primary" onClick={retry}>
                  重试
                </button>
              ) : (
                <button className="primary" onClick={openLibrary}>
                  去选词库
                </button>
              )}
            </div>
          )}
          {swipeHint && (
            <div className="feed-swipe-hint" aria-hidden="true">
              {swipeHint}
            </div>
          )}
          {entry && !message && !undo && (
            <div className="feed-swipe-guide">
              <span>← 我会了</span><span>上下换词</span><span>收藏生词 →</span>
            </div>
          )}
          {(message || undo) && (
            <div className="feed-status feed-status-actions">
              <span role="status">
                {message || (undo?.kind === "favorite" ? "生词已加入收藏" : "已标为会了")}
              </span>
              {undo && <button onClick={() => void undoMark()}>撤销</button>}
            </div>
          )}
        </div>
        {notices && <div className="feed-notices">{notices}</div>}
        {navigation}
        {overlay}
        <dialog
          className="feed-dialog"
          ref={dialog}
          aria-labelledby="feed-detail-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) dialog.current?.close();
          }}
          onClose={() => {
            setDetailOpen(false);
            stopWordAudio();
          }}
        >
          <div className="feed-dialog-panel">
            {detailOpen && entry && (
              <WordDetails
                key={entry.id}
                entry={entry}
                favorite={favorite}
                partOfSpeech={partOfSpeech}
                toggle={() => void saveFavorite()}
                close={() => dialog.current?.close()}
              />
            )}
          </div>
        </dialog>
      </section>
    </main>
  );
}
