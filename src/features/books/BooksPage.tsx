import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  Search,
  X,
} from "lucide-react";
import { useLayoutEffect, useEffect, useRef, useState } from "react";
import { useWords } from "../../app/AppProvider";
import type { Book, Lexicon } from "../../content/types";
import {
  isStudentLibrary,
  type StudentCourse,
} from "../parent/student-library";
import { lastUnits } from "../../storage/book-progress";
import { useKnownWords } from "../feed/useKnownWords";
import { currentAttempts, visibleLexicons } from "../../learning/plans";

const categories = [
  ["all", "全部"],
  ["student", "学生端"],
  ["polly", "Polly"],
  ["school", "校内同步"],
  ["custom", "自定义"],
] as const;
type Category = (typeof categories)[number][0];

function categoryLabel(book: Book | null, id: string) {
  if (isStudentLibrary(id)) return "学生端";
  if (!book) return "自定义";
  if (book.seriesId === "polly-foreign") return "Polly 外教";
  if (book.seriesId === "polly") return "Polly 小班";
  return "校内同步";
}

export function BookPicker() {
  const {
    learningUserId,
    books,
    lexicons,
    snapshot,
    currentLexicon,
    currentUnitId,
    bookIssues,
    loadingBooks,
    retryBook,
    studentLibraries,
    selectBook,
    closeLibrary,
  } = useWords();
  const previousRow = useRef<string | null>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const saving = useRef(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category>("all");
  const [selectedId, setSelectedId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const available = visibleLexicons(snapshot, lexicons);
  const userId = learningUserId;
  const { ids: known } = useKnownWords(userId);
  const [recent] = useState(() => {
    const units = lastUnits(userId);
    if (currentLexicon && currentUnitId)
      units[currentLexicon.id] = currentUnitId;
    return units;
  });
  const practiced = new Set(
    currentAttempts(snapshot, available).map((a) => a.entryId),
  );
  function progress(entries: Lexicon["entries"]) {
    const learned = entries.filter((e) => known.has(e.id)).length;
    const spelled = entries.filter((e) => practiced.has(e.id)).length;
    return [
      entries.length + " 个词",
      learned && "会了 " + learned,
      spelled && "已练 " + spelled,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  const selected = available.find((lexicon) => lexicon.id === selectedId);
  const selectedCourse = studentLibraries.courses.find(
    ({ id }) => id === selectedId,
  );
  const selectedCourseIssue =
    selectedCourse && studentLibraries.courseStates[selectedCourse.id]?.error;
  const choosingUnit = !!(selected || selectedCourse);
  const loaded = new Map(
    available.flatMap((item) =>
      item.book ? [[item.book.id, item] as const] : [],
    ),
  );
  const hidden = new Set([
    ...snapshot.preferences.archivedLexiconIds,
    ...snapshot.preferences.removedLexiconIds,
  ]);
  const options: {
    id: string;
    book: Book | null;
    lexicon?: Lexicon;
    title: string;
    course?: StudentCourse;
  }[] = [
    ...studentLibraries.courses
      .filter(({ id }) => !hidden.has(id))
      .map((course) => ({
        ...course,
        course,
        book: null,
        lexicon: available.find(({ id }) => id === course.id),
      })),
    ...books
      .filter(
        (book) =>
          !hidden.has(book.id) &&
          !lexicons.some(
            (item) => item.book?.id === book.id && hidden.has(item.id),
          ),
      )
      .map((book) => ({
        id: book.id,
        book,
        lexicon: loaded.get(book.id),
        title: book.title,
      })),
    ...available
      .filter(
        (item) =>
          !isStudentLibrary(item.id) &&
          (!item.book || !books.some((book) => book.id === item.book?.id)),
      )
      .map((item) => ({
        id: item.id,
        book: item.book,
        lexicon: item,
        title: item.title,
      })),
  ];
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = options.filter(({ book, title, id }) => {
    const label = categoryLabel(book, id);
    const type = isStudentLibrary(id)
      ? "student"
      : label.startsWith("Polly")
        ? "polly"
        : label === "自定义"
          ? "custom"
          : "school";
    return (
      (category === "all" || type === category) &&
      terms.every((term) =>
        [title, label, book?.edition, book?.level, book?.id]
          .join(" ")
          .toLowerCase()
          .includes(term),
      )
    );
  });
  if (!terms.length && category === "all") {
    const index = matches.findIndex(
      (option) => option.lexicon?.id === currentLexicon?.id && !!option.lexicon,
    );
    if (index > 0) matches.unshift(...matches.splice(index, 1));
  }

  useLayoutEffect(() => {
    const trigger = document.activeElement;
    const dialog = sheet.current;
    if (dialog && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.open = true;
    }
    return () => {
      if (dialog?.open && typeof dialog.close === "function") dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const previous = previousRow.current;
    if (!selectedId && previous) {
      previousRow.current = null;
      const row = Array.from(
        sheet.current?.querySelectorAll<HTMLButtonElement>("[data-book-id]") ??
          [],
      ).find((button) => button.dataset.bookId === previous);
      if (row && !row.disabled) {
        row.focus();
        return;
      }
    }
    heading.current?.focus();
  }, [selectedId]);

  async function choose(lexicon: Lexicon, unitId?: string) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      await selectBook(lexicon.id, unitId);
      closeLibrary();
    } catch {
      setError("没有保存成功，请重试。");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function dismiss() {
    if (!saving.current) closeLibrary();
  }

  return (
    <dialog
      className="library-picker"
      ref={sheet}
      aria-labelledby="library-picker-title"
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <div className="library-picker-surface">
        <header className="library-picker-header">
          <div>
            <h2 id="library-picker-title" ref={heading} tabIndex={-1}>
              {choosingUnit ? "选择单元" : "选择词库"}
            </h2>
            <p aria-live="polite">
              {selected?.title ??
                selectedCourse?.title ??
                `共 ${matches.length} 个词库`}
            </p>
          </div>
          <button
            type="button"
            className="library-picker-icon"
            aria-label="关闭词库选择"
            onClick={dismiss}
            disabled={busy}
          >
            <X size={21} />
          </button>
        </header>
        {error && (
          <p className="library-picker-error" role="alert">
            {error}
          </p>
        )}
        {choosingUnit ? (
          <>
            <button
              type="button"
              className="library-picker-back"
              onClick={() => {
                setError("");
                setSelectedId(undefined);
              }}
              disabled={busy}
            >
              <ArrowLeft size={17} /> 返回词库列表
            </button>
            <div className="library-picker-list" key={selectedId}>
              {!selected && selectedCourse && (
                <div className="library-picker-empty">
                  <p role="status">{selectedCourseIssue ?? "正在加载单元…"}</p>
                  {selectedCourseIssue && (
                    <button
                      type="button"
                      className="library-picker-back"
                      onClick={() => {
                        void studentLibraries
                          .openCourse(selectedCourse)
                          .catch(() => {});
                      }}
                    >
                      重试
                    </button>
                  )}
                </div>
              )}
              {selected &&
                [...selected.units]
                  .sort(
                    (a, b) =>
                      Number(b.id === recent[selected.id]) -
                      Number(a.id === recent[selected.id]),
                  )
                  .map((unit) => {
                    const active =
                      selected.id === currentLexicon?.id &&
                      currentUnitId === unit.id;
                    return (
                      <button
                        type="button"
                        className="library-picker-row"
                        key={unit.id}
                        aria-label={unit.title}
                        aria-current={active || undefined}
                        disabled={busy}
                        onClick={() => void choose(selected, unit.id)}
                      >
                        <span>
                          <strong>{unit.title}</strong>
                          <small>
                            {unit.id === recent[selected.id] &&
                              (active ? "当前单元 · " : "上次学习 · ")}
                            {progress(
                              selected.entries.filter(
                                (entry) => entry.unitId === unit.id,
                              ),
                            )}
                          </small>
                        </span>
                        {active ? (
                          <Check size={18} />
                        ) : (
                          <ChevronRight size={18} />
                        )}
                      </button>
                    );
                  })}
            </div>
          </>
        ) : (
          <>
            <label className="library-picker-search">
              <Search size={18} aria-hidden="true" />
              <input
                type="search"
                aria-label="搜索词库或分类"
                placeholder="搜索词库、分类或级别"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <div
              className="library-picker-filters"
              role="group"
              aria-label="词库分类"
            >
              {categories
                .filter(
                  ([id]) =>
                    id !== "student" || studentLibraries.status !== "idle",
                )
                .map(([id, label]) => (
                  <button
                    type="button"
                    key={id}
                    aria-pressed={category === id}
                    onClick={() => setCategory(id)}
                  >
                    {label}
                  </button>
                ))}
            </div>
            <div className="library-picker-list" key="catalog">
              {(category === "all" || category === "student") &&
                studentLibraries.status === "loading" && (
                  <p className="library-picker-empty" role="status">
                    正在加载学生端词库…
                  </p>
                )}
              {(category === "all" || category === "student") &&
                studentLibraries.error && (
                  <div className="library-picker-empty">
                    <p role="status">{studentLibraries.error}</p>
                    <button
                      type="button"
                      className="library-picker-back"
                      onClick={studentLibraries.refresh}
                    >
                      重试
                    </button>
                  </div>
                )}
              {matches.map(({ id, book, lexicon, title, course }) => {
                const active = !!lexicon && lexicon.id === currentLexicon?.id;
                const courseState = studentLibraries.courseStates[id];
                const pending =
                  courseState?.loading || (!!book && loadingBooks[book.id]);
                const unavailable =
                  !course && !lexicon && book?.readiness !== "verified";
                const previous =
                  lexicon && !active && lexicon.units.length > 1
                    ? lexicon.units.find(
                        (unit) => unit.id === recent[lexicon.id],
                      )
                    : undefined;
                const label = lexicon
                  ? `${categoryLabel(book, id)} · ${progress(lexicon.entries)}${active ? " · 当前词库" : ""}`
                  : pending
                    ? "正在加载…"
                    : course
                      ? (courseState?.error ?? "学生端 · 查看单元")
                      : unavailable
                        ? "暂未开放"
                        : "点按重新加载";
                return (
                  <div className="library-book" key={id}>
                    <button
                      type="button"
                      className="library-picker-row"
                      data-book-id={id}
                      aria-label={title}
                      aria-describedby={`book-info-${id}`}
                      disabled={busy || pending || unavailable}
                      aria-current={active || undefined}
                      onClick={() => {
                        if (!lexicon) {
                          if (course) {
                            setError("");
                            previousRow.current = id;
                            setSelectedId(course.id);
                            void studentLibraries
                              .openCourse(course)
                              .catch(() => {});
                          } else if (book) void retryBook(book);
                        } else if (lexicon.units.length === 1) {
                          void choose(lexicon, lexicon.units[0].id);
                        } else {
                          setError("");
                          previousRow.current = id;
                          setSelectedId(lexicon.id);
                        }
                      }}
                    >
                      <BookOpen size={19} />
                      <span>
                        <strong>{title}</strong>
                        <small id={`book-info-${id}`}>{label}</small>
                        {book && bookIssues[book.id] && (
                          <small>{bookIssues[book.id]}</small>
                        )}
                      </span>
                      {active ? (
                        <Check size={18} />
                      ) : (
                        <ChevronRight size={18} />
                      )}
                    </button>
                    {lexicon && previous && (
                      <button
                        type="button"
                        className="library-resume"
                        disabled={busy}
                        onClick={() => void choose(lexicon, previous.id)}
                      >
                        继续上次 · {previous.title} <ChevronRight size={15} />
                      </button>
                    )}
                  </div>
                );
              })}
              {!matches.length &&
                (category !== "student" ||
                  studentLibraries.status === "ready") && (
                  <p className="library-picker-empty" role="status">
                    {terms.length || category !== "all"
                      ? "没有找到匹配的词库。"
                      : "暂时没有可用词库，请联网后重新打开。"}
                    {(terms.length > 0 || category !== "all") && (
                      <button
                        type="button"
                        className="library-picker-back"
                        onClick={() => {
                          setQuery("");
                          setCategory("all");
                          sheet.current?.querySelector("input")?.focus();
                        }}
                      >
                        清除筛选
                      </button>
                    )}
                  </p>
                )}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
