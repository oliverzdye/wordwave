import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  Search,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useWords } from "../../app/AppProvider";
import type { Book, Lexicon } from "../../content/types";
import { visibleLexicons } from "../../learning/plans";

const categories = [
  ["all", "全部"],
  ["polly", "Polly"],
  ["school", "校内同步"],
  ["custom", "自定义"],
] as const;
type Category = (typeof categories)[number][0];

function categoryLabel(book: Book | null) {
  if (!book) return "自定义";
  if (book.seriesId === "polly-foreign") return "Polly 外教";
  if (book.seriesId === "polly") return "Polly 小班";
  return "校内同步";
}

export function BookPicker() {
  const {
    books,
    lexicons,
    snapshot,
    currentLexicon,
    currentUnitId,
    bookIssues,
    loadingBooks,
    retryBook,
    selectBook,
    closeLibrary,
  } = useWords();
  const sheet = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const saving = useRef(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category>("all");
  const [selectedId, setSelectedId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const available = visibleLexicons(snapshot, lexicons);
  const selected = available.find((lexicon) => lexicon.id === selectedId);
  const loaded = new Map(
    available.flatMap((item) =>
      item.book ? [[item.book.id, item] as const] : [],
    ),
  );
  const hidden = new Set([
    ...snapshot.preferences.archivedLexiconIds,
    ...snapshot.preferences.removedLexiconIds,
  ]);
  const options = [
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
          !item.book || !books.some((book) => book.id === item.book?.id),
      )
      .map((item) => ({
        id: item.id,
        book: item.book,
        lexicon: item,
        title: item.title,
      })),
  ];
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = options.filter(({ book, title }) => {
    const label = categoryLabel(book);
    const type = label.startsWith("Polly")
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

  useEffect(() => {
    const dialog = sheet.current;
    if (dialog && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.open = true;
    }
    return () => {
      if (dialog?.open && typeof dialog.close === "function") dialog.close();
    };
  }, []);

  useEffect(() => {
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
              {selected ? "选择单元" : "选择词库"}
            </h2>
            <p>{selected ? selected.title : `共 ${options.length} 个词库`}</p>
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
        {selected ? (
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
            <div className="library-picker-list" key={selected.id}>
              {selected.units.map((unit) => {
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
                        {
                          selected.entries.filter(
                            (entry) => entry.unitId === unit.id,
                          ).length
                        }{" "}
                        个词
                      </small>
                    </span>
                    {active ? <Check size={18} /> : <ChevronRight size={18} />}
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
              {categories.map(([id, label]) => (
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
              {matches.map(({ id, book, lexicon, title }) => {
                const active = !!lexicon && lexicon.id === currentLexicon?.id;
                const pending = !!book && loadingBooks[book.id];
                const unavailable = !lexicon && book?.readiness !== "verified";
                const label = lexicon
                  ? `${categoryLabel(book)} · ${lexicon.entries.length} 个词${active ? " · 当前词库" : ""}`
                  : pending
                    ? "正在加载…"
                    : unavailable
                      ? "暂未开放"
                      : "点按重新加载";
                return (
                  <button
                    type="button"
                    className="library-picker-row"
                    key={id}
                    aria-label={title}
                    disabled={busy || pending || unavailable}
                    aria-current={active || undefined}
                    onClick={() => {
                      if (!lexicon) {
                        if (book) void retryBook(book);
                      } else if (lexicon.units.length === 1) {
                        void choose(lexicon, lexicon.units[0].id);
                      } else {
                        setError("");
                        setSelectedId(lexicon.id);
                      }
                    }}
                  >
                    <BookOpen size={19} />
                    <span>
                      <strong>{title}</strong>
                      <small>{label}</small>
                      {book && bookIssues[book.id] && (
                        <small>{bookIssues[book.id]}</small>
                      )}
                    </span>
                    {active ? <Check size={18} /> : <ChevronRight size={18} />}
                  </button>
                );
              })}
              {!matches.length && (
                <p className="library-picker-empty" role="status">
                  没有找到词库，试试其他关键词或分类。
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
