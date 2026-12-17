import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { useWords } from "../../app/AppProvider";
import { userMessage } from "../../app/messages";
import type { Entry, Lexicon } from "../../content/types";
import { parseLexicon } from "../../content/schema";
import { Modal } from "./Modal";
const wordKinds = [
  ["word", "单词"],
  ["phrase", "短语"],
  ["properNoun", "专有名词"],
  ["play", "扩展词"],
] as const;
const casePolicies = [
  ["insensitive", "忽略大小写"],
  ["exact", "按原文大小写"],
] as const;

function WordKindSelector({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Entry["kind"];
  onChange: (value: Entry["kind"]) => void;
}) {
  function close(menu: HTMLDetailsElement) {
    menu.querySelector("summary")?.focus();
    menu.open = false;
  }

  return (
    <details
      className="word-kind"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          event.currentTarget.open = false;
        }
      }}
      onKeyDownCapture={(event) => {
        if (event.key === "Escape" && event.currentTarget.open) {
          event.preventDefault();
          event.stopPropagation();
          close(event.currentTarget);
        }
      }}
    >
      <summary className="secondary" aria-label={label}>
        <span>{wordKinds.find(([id]) => id === value)?.[1]}</span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className="word-kind-options" role="group" aria-label={label}>
        {wordKinds.map(([id, name]) => (
          <button
            type="button"
            aria-pressed={value === id}
            key={id}
            onClick={(event) => {
              onChange(id);
              const menu = event.currentTarget.closest("details");
              if (menu) close(menu);
            }}
          >
            {name}
            {value === id && <Check size={14} aria-hidden="true" />}
          </button>
        ))}
      </div>
    </details>
  );
}

export function LexiconManager() {
  const { repo, snapshot, preferences, refresh, go } = useWords();
  const [edit, setEdit] = useState<Lexicon | null>(null),
    [remove, setRemove] = useState<Lexicon | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  async function task(fn: () => Promise<unknown>, message: string) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await fn();
      await refresh();
      setEdit(null);
      setRemove(null);
      setNotice(message);
    } catch (e) {
      await refresh();
      setNotice(userMessage(e, "未能保存，请检查词表内容后重试。"));
    } finally {
      setBusy(false);
    }
  }
  function updateEntry(index: number, field: string, value: string) {
    setEdit((l) =>
      l
        ? {
            ...l,
            entries: l.entries.map((e, i) =>
              i === index
                ? {
                    ...e,
                    [field]: value,
                    ...(field === "english" ? { acceptedAnswers: [] } : {}),
                  }
                : e,
            ),
          }
        : null,
    );
  }
  return (
    <section className="panel lexicon-manager">
      <div className="section-title">
        <h2>管理课堂词表</h2>
        <span className="quiet-label">
          {snapshot.customLexicons.length} 份词表
        </span>
      </div>
      {!snapshot.customLexicons.length && (
        <p className="muted">还没有自己的词表，在下方添加老师布置的单词吧。</p>
      )}
      {snapshot.customLexicons.map((l) => {
        const archived = snapshot.preferences.archivedLexiconIds.includes(l.id);
        return (
          <div className="manage-row" key={l.id}>
            <div>
              <strong>{l.title}</strong>
              <p className="fine-print">
                {l.entries.length} 个词 ·{" "}
                {archived ? "已归档，暂不安排练习" : "使用中"}
              </p>
            </div>
            <div className="manage-actions">
              <button
                className="text-button"
                aria-label={"编辑 " + l.title}
                onClick={() => {
                  setEdit(structuredClone(l));
                  setNotice("");
                }}
              >
                编辑
              </button>
              <button
                className="text-button"
                aria-label={(archived ? "恢复 " : "归档 ") + l.title}
                disabled={busy}
                onClick={() =>
                  void task(
                    () =>
                      preferences({
                        archivedLexiconIds: archived
                          ? snapshot.preferences.archivedLexiconIds.filter(
                              (id) => id !== l.id,
                            )
                          : [...snapshot.preferences.archivedLexiconIds, l.id],
                      }),
                    archived ? "词表已恢复。" : "词表已归档，学习记录已保留。",
                  )
                }
              >
                {archived ? "恢复" : "归档"}
              </button>
              <button
                className="text-button danger"
                aria-label={"删除 " + l.title}
                onClick={() => setRemove(l)}
              >
                删除
              </button>
              {!archived && (
                <button
                  className="text-button"
                  onClick={() => go("words/" + encodeURIComponent(l.id))}
                >
                  去练习
                </button>
              )}
            </div>
          </div>
        );
      })}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {edit && (
        <Modal title="编辑课堂词表" onCancel={() => !busy && setEdit(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void task(async () => {
                const parsed = parseLexicon({
                  ...edit,
                  title: edit.title.trim(),
                  contentVersion: crypto.randomUUID(),
                  entries: edit.entries.map((entry, i) => ({
                    ...entry,
                    english: entry.english.trim(),
                    chinese: entry.chinese.trim(),
                    order: i + 1,
                  })),
                });
                await repo.updateLexicon(parsed, edit.contentVersion);
              }, "词表已更新，已有学习记录已保留。");
            }}
          >
            <label className="field-label" htmlFor="edit-title">
              编辑词表名称
            </label>
            <input
              id="edit-title"
              value={edit.title}
              maxLength={100}
              required
              onChange={(e) => setEdit({ ...edit, title: e.target.value })}
            />
            <p className="fine-print">
              正在进行的练习保留原题目，修改后的内容从新练习开始使用。
            </p>
            <div className="edit-entries">
              {edit.entries.map((entry, i) => (
                <div className="edit-entry" key={entry.id}>
                  <span>{i + 1}</span>
                  <input
                    aria-label={`第 ${i + 1} 个英文`}
                    value={entry.english}
                    required
                    maxLength={300}
                    onChange={(e) => updateEntry(i, "english", e.target.value)}
                  />
                  <input
                    aria-label={`第 ${i + 1} 个中文`}
                    value={entry.chinese}
                    required
                    maxLength={300}
                    onChange={(e) => updateEntry(i, "chinese", e.target.value)}
                  />
                  <div className="edit-entry-options">
                    <WordKindSelector
                      label={`第 ${i + 1} 个词类`}
                      value={entry.kind}
                      onChange={(value) => updateEntry(i, "kind", value)}
                    />
                    <div className="case-options" role="group" aria-label={`第 ${i + 1} 个大小写要求`}>
                      {casePolicies.map(([id, label]) => (
                        <button
                          type="button"
                          key={id}
                          aria-pressed={entry.casePolicy === id}
                          onClick={() => updateEntry(i, "casePolicy", id)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="text-button"
                    aria-label={`移除第 ${i + 1} 个词`}
                    onClick={() =>
                      setEdit({
                        ...edit,
                        entries: edit.entries.filter((e) => e.id !== entry.id),
                      })
                    }
                  >
                    移除
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="text-button"
              disabled={busy || edit.entries.length >= 1000}
              onClick={() =>
                setEdit({
                  ...edit,
                  entries: [
                    ...edit.entries,
                    {
                      id: edit.id + ":" + crypto.randomUUID(),
                      bookId: null,
                      unitId: edit.units[0].id,
                      order: edit.entries.length + 1,
                      english: "",
                      chinese: "",
                      acceptedAnswers: [],
                      casePolicy: "insensitive",
                      kind: "word",
                      source: { url: "用户自建词表", page: null },
                      audit: "draft",
                    },
                  ],
                })
              }
            >
              添加一个词
            </button>
            {notice && <p role="alert">{notice}</p>}
            <div className="action-row">
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setEdit(null)}
              >
                取消
              </button>
              <button
                type="submit"
                className="primary"
                disabled={busy || !edit.entries.length}
              >
                保存修改
              </button>
            </div>
          </form>
        </Modal>
      )}
      {remove && (
        <Modal title="删除这份词表？" onCancel={() => !busy && setRemove(null)}>
          <p>
            “{remove.title}
            ”将从词库中移除，已有学习记录保留。以后还想练，建议先归档。
          </p>
          <div className="action-row">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => setRemove(null)}
            >
              取消
            </button>
            <button
              className="danger-button"
              disabled={busy}
              onClick={() =>
                void task(
                  () => repo.removeLexicon(remove.id),
                  "词表已删除，历史学习记录已保留。",
                )
              }
            >
              确认删除词表
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
