import { clearBookProgress } from "../../storage/book-progress";
import { useState } from "react";
import {
  ArrowLeft,
  Download,
  Upload,
  Plus,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { clearSelectionDraft } from "../../storage/selection-draft";
import { routes } from "../../app/routes";
import { Modal } from "./Modal";
import { LexiconManager } from "./LexiconManager";
import { clearKnownWords } from "../feed/useKnownWords";
import { SyncPanel } from "../sync/SyncPanel";
import { useWords, act } from "../../app/AppProvider";
import { parseLexicon } from "../../content/schema";
import type { Lexicon } from "../../content/types";
import {
  parseBackupFiles,
  serializeBackupFiles,
  summarizeBackup,
} from "../../storage/backup";
import type { Backup } from "../../storage/types";
import { UserMessageError, userMessage } from "../../app/messages";
function download(name: string, text: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function SettingsPage() {
  const { repo, refresh, setError, go, authUser, syncStatus } = useWords();
  const identity = authUser
    ? `已登录 · ${syncStatus === "synced" ? "学习记录已同步" : "记录保存在本机并等待同步"}`
    : "游客模式 · 记录保存在本机";
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [name, setName] = useState(""),
    [text, setText] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState<
      | { kind: "backup"; data: Backup }
      | { kind: "lexicon"; data: Lexicon }
      | null
    >(null),
    [clear, setClear] = useState(false),
    [exportFiles, setExportFiles] = useState<
      { name: string; content: string }[]
    >([]);
  async function task(
    fn: () => Promise<void>,
    failure = "操作未完成，请重试。",
  ) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await fn();
      await refresh();
    } catch (e) {
      setNotice(userMessage(e, failure));
    } finally {
      setBusy(false);
    }
  }
  async function create() {
    await task(async () => {
      const id = "custom:" + crypto.randomUUID();
      const lines = text
        .trim()
        .split(/\n/)
        .filter((x) => x.trim());
      if (!name.trim() || !lines.length || lines.length > 1000)
        throw new UserMessageError("请填写词表名称和 1–1000 行单词。");
      const entries = lines.map((line, i) => {
        const parts = line.split(/\s*[=|\t]\s*/);
        if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim())
          throw new UserMessageError(
            `第 ${i + 1} 行格式不对，请使用 英文 = 中文`,
          );
        const english = parts[0].trim();
        if (english.length > 300 || parts[1].trim().length > 300)
          throw new UserMessageError(
            `第 ${i + 1} 行太长了，请将英文和中文分别控制在 300 字以内。`,
          );
        return {
          id: id + ":" + crypto.randomUUID(),
          bookId: null,
          unitId: "unit-1",
          order: i + 1,
          english,
          chinese: parts[1].trim(),
          acceptedAnswers: [],
          casePolicy: /^[A-Z]/.test(english) ? "exact" : "insensitive",
          kind: english.includes(" ") ? "phrase" : "word",
          source: { url: "用户自建词表", page: null },
          audit: "draft",
        };
      });
      await repo.importLexicon(
        parseLexicon({
          schemaVersion: 1,
          id,
          origin: "custom",
          contentVersion: "1",
          title: name.trim(),
          book: null,
          units: [{ id: "unit-1", title: "我的单词", order: 1 }],
          entries,
        }),
      );
      setName("");
      setText("");
      setCreatedId(id);
      setNotice("词表已保存，可以开始练习了。");
    });
  }
  async function file(files: File[], kind: "backup" | "lexicon") {
    if (!files.length) return;
    await task(
      async () => {
        if (files.some((file) => file.size > 5 * 1024 * 1024))
          throw new UserMessageError("文件太大了，请选择小于 5 MB 的文件。");
        const texts = await Promise.all(
          files.map(
            (file) =>
              new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = () =>
                  reject(new UserMessageError("无法读取文件，请重新选择。"));
                reader.readAsText(file);
              }),
          ),
        );
        if (kind === "backup")
          setPending({ kind, data: parseBackupFiles(texts) });
        else {
          const data = parseLexicon(JSON.parse(texts[0]));
          if (data.origin !== "custom")
            throw new UserMessageError(
              "这里可以导入自定义词表。练习随书词表请前往「词库」。",
            );
          setPending({ kind, data });
        }
      },
      kind === "backup"
        ? "无法读取这份备份，请选择从 WordWave 下载的备份文件。"
        : "词表文件无法识别，请检查文件，或直接粘贴单词创建词表。",
    );
  }
  return (
    <>
      <button className="back-link" onClick={() => go(routes.progress)}>
        <ArrowLeft size={16} /> 返回我的
      </button>
      <div className="page-heading">
        <div>
          <h1>词表与备份</h1>
          <p className="muted">管理自定义词表、学习备份和同步。</p>
        </div>
      </div>
      <p className="local-badge">
        <span>{identity}</span>
      </p>
      <LexiconManager />
      <div className="settings-grid">
        <section className="panel">
          <div className="section-title">
            <h2>
              <Plus size={20} />
              创建自己的词表
            </h2>
            <span className="quiet-label">自定义词表</span>
          </div>
          <p className="muted">
            把老师布置的单词放进来。每行一个词，用等号隔开英文和中文。
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <label className="field-label" htmlFor="list-name">
              词表名称
            </label>
            <input
              id="list-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：本周课堂单词"
              maxLength={100}
            />
            <label className="field-label" htmlFor="list-words">
              单词与中文
            </label>
            <textarea
              id="list-words"
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={"apple = 苹果\nhappy = 高兴的"}
              maxLength={100000}
            />
            <p className="fine-print">请按课本填写大小写，例如 Monday。</p>
            <button className="primary" disabled={busy} type="submit">
              保存词表
              <Plus size={16} />
            </button>
          </form>
          <div className="file-option">
            <span>已经有词表文件？</span>
            <label className="file-button secondary">
              <Upload size={16} />
              导入词表
              <input
                aria-label="导入词表"
                type="file"
                accept=".json,application/json"
                disabled={busy}
                onChange={(e) => {
                  void file(Array.from(e.target.files ?? []), "lexicon");
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </section>
        <div className="settings-stack">
          <SyncPanel />
          <section className="panel backup-panel">
            <span className="stat-icon mint">
              <ShieldCheck size={22} />
            </span>
            <h2>学习记录备份</h2>
            <p>
              未登录时记录仅保存在当前浏览器；登录后可自动同步。清理浏览器之前，下载一份备份更安心。
            </p>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                void task(async () => {
                  const files = serializeBackupFiles(await repo.read());
                  setExportFiles(files.length > 1 ? files : []);
                  if (files.length === 1)
                    download(files[0].name, files[0].content);
                  setNotice(
                    files.length === 1
                      ? "备份已生成，请妥善保存下载的文件。"
                      : `备份分为 ${files.length} 份，请逐一下载并放在同一个文件夹中。`,
                  );
                })
              }
            >
              <Download size={18} />
              下载学习备份
            </button>
            {exportFiles.length > 1 && (
              <div className="backup-parts">
                <p>
                  请下载全部 {exportFiles.length} 份；恢复时一次选中全部文件。
                </p>
                {exportFiles.map((part, i) => (
                  <button
                    className="secondary"
                    key={part.name}
                    onClick={() => download(part.name, part.content)}
                  >
                    下载第 {i + 1} / {exportFiles.length} 份
                  </button>
                ))}
              </div>
            )}
            <label className="file-button secondary">
              <Upload size={16} />
              恢复学习备份
              <input
                aria-label="恢复学习备份"
                type="file"
                multiple
                accept=".json,application/json"
                disabled={busy}
                onChange={(e) => {
                  void file(Array.from(e.target.files ?? []), "backup");
                  e.target.value = "";
                }}
              />
            </label>
            <p className="fine-print">
              恢复前会让你核对内容；相同作答不会重复计数。
            </p>
          </section>
          <section className="panel">
            <h2>
              <Smartphone size={20} />
              像应用一样打开
            </h2>
            <p className="muted">
              iPhone / iPad：在 Safari 的分享菜单中选择“添加到主屏幕”。Android /
              电脑：使用浏览器菜单中的“安装应用”。
            </p>
            <p className="fine-print">
              联网打开过的词表，之后也能离线练习。找不到安装选项时，请用手机或电脑自带的浏览器打开。
            </p>
          </section>
        </div>
      </div>
      {createdId && (
        <button
          className="primary"
          onClick={() => go("words/" + encodeURIComponent(createdId))}
        >
          去练刚刚创建的词表
        </button>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <div className="danger-zone">
        <p>
          清空后，当前身份在此浏览器中的自定义词表和学习记录将被删除，不会删除云端备份；下次同步可能恢复云端记录。建议先下载备份。
        </p>
        <button className="text-button danger" onClick={() => setClear(true)}>
          清空本机数据
        </button>
      </div>
      {pending && (
        <Modal
          title={
            pending.kind === "backup"
              ? "核对要恢复的学习记录"
              : "核对要导入的词表"
          }
          onCancel={() => setPending(null)}
        >
          {pending.kind === "backup" ? (
            <p>
              包含 {summarizeBackup(pending.data).attempts} 次作答、
              {pending.data.data.coachSessions.length > 0 && (
                <>{pending.data.data.coachSessions.length} 轮听写、</>
              )}
              {pending.data.data.customLexicons.length}{" "}
              份自定义词表。将与本机记录合并。
            </p>
          ) : (
            <p>
              {pending.data.title} · {pending.data.entries.length} 个词条
            </p>
          )}
          <div className="action-row">
            <button className="secondary" onClick={() => setPending(null)}>
              取消
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                void task(async () => {
                  if (pending.kind === "backup")
                    await repo.mergeBackup(pending.data);
                  else await repo.importLexicon(pending.data);
                  setPending(null);
                  setNotice("导入完成，已有记录已保留。");
                })
              }
            >
              确认导入
            </button>
          </div>
        </Modal>
      )}
      {clear && (
        <Modal title="确定清空本机数据？" onCancel={() => setClear(false)}>
          <p>这会移除本机的学习记录、自定义词表和「我会的词」标记。已有备份文件不受影响。</p>
          <div className="action-row">
            <button className="secondary" onClick={() => setClear(false)}>
              取消
            </button>
            <button
              className="danger-button"
              disabled={busy}
              onClick={() =>
                void task(async () => {
                  await repo.clear();
                  clearSelectionDraft();
                  clearBookProgress(authUser?.id ?? null);
                  clearKnownWords(authUser?.id ?? null);
                  setClear(false);
                  setError("");
                  setNotice("本机数据已清空。");
                })
              }
            >
              确认清空
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
