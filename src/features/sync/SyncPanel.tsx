import { useEffect, useState } from "react";
import { Cloud, LogOut, RefreshCw } from "lucide-react";
import { useWords } from "../../app/AppProvider";
import { userMessage } from "../../app/messages";
import type { SyncStatus } from "./sync-engine";

function formatRelative(iso: string | null): string {
  if (!iso) return "尚未同步";
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "尚未同步";
  const diff = Date.now() - then;
  const min = Math.floor(diff / 60000);
  if (min < 1) return "刚刚同步过";
  if (min < 60) return `${min} 分钟前同步`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前同步`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} 天前同步`;
  return new Date(then).toLocaleDateString("zh-CN");
}

const statusText: Record<SyncStatus, string> = {
  idle: "等待同步",
  initializing: "正在准备云端数据…",
  pending: "有记录等待同步",
  syncing: "正在同步…",
  synced: "学习记录已同步",
  offline: "离线待同步，联网后自动补传",
  error: "同步失败，请点“立即同步”重试",
  conflict: "数据冲突，已暂停自动同步",
  cleared: "本机已清空，云端备份仍保留",
};

type AuthMode = "login" | "register" | "forgot";

export function SyncPanel() {
  const {
    supabaseReady,
    authUser,
    lastSyncAt,
    syncStatus,
    syncError,
    passwordRecovery,
    signUp,
    signIn,
    resetPassword,
    updatePassword,
    signOut,
    syncNow,
  } = useWords();
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setNotice("");
    setPassword("");
    setConfirmation("");
  }, [authUser?.id]);

  if (!supabaseReady) return null;

  async function run(fn: () => Promise<unknown>, ok = "", failure = "操作未完成，请重试。") {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await fn();
      if (ok) setNotice(ok);
    } catch (e) {
      setNotice(userMessage(e, failure));
    } finally {
      setBusy(false);
    }
  }

  function changeMode(next: AuthMode) {
    setMode(next);
    setPassword("");
    setConfirmation("");
    setNotice("");
  }

  function submitAuth() {
    const trimmed = email.trim();
    if (mode === "forgot") {
      void run(
        () => resetPassword(trimmed),
        "如果该邮箱可以重设密码，我们会发送一封邮件，请查收。",
        "重设邮件暂时发送失败，请稍后重试。",
      );
      return;
    }
    if (mode === "register" && password !== confirmation) {
      setNotice("两次输入的密码不一致。");
      return;
    }
    void run(
      () =>
        mode === "register"
          ? signUp(trimmed, password)
          : signIn(trimmed, password),
      "",
      mode === "register" ? "注册失败，请稍后重试。" : "登录失败，请稍后重试。",
    );
  }

  function submitNewPassword() {
    if (password !== confirmation) {
      setNotice("两次输入的密码不一致。");
      return;
    }
    void run(
      () => updatePassword(password),
      "密码已重设，学习记录会继续自动同步。",
      "密码重设失败，请重新打开邮件中的链接。",
    );
  }

  const recovery = passwordRecovery;
  const syncing = syncStatus === "initializing" || syncStatus === "syncing";

  return (
    <section className="panel sync-panel">
      <span className="stat-icon mint">
        <Cloud size={22} />
      </span>
      <h2>账号与云端同步</h2>
      {recovery ? (
        <>
          <p className="muted">请设置一个新密码。原密码不会被保存或展示。</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitNewPassword();
            }}
          >
            <label className="field-label" htmlFor="sync-new-password">新密码</label>
            <input
              id="sync-new-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
            <label className="field-label" htmlFor="sync-new-confirmation">再次输入新密码</label>
            <input
              id="sync-new-confirmation"
              type="password"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
            <button className="primary" disabled={busy} type="submit">
              {busy ? "正在保存…" : "保存新密码"}
            </button>
          </form>
        </>
      ) : authUser ? (
        <>
          <p className="muted">已登录：<strong>{authUser.email}</strong></p>
          <p className={`sync-status ${syncStatus}`} role="status">
            {statusText[syncStatus]}
          </p>
          <p className="fine-print">上次 {formatRelative(lastSyncAt)}。</p>
          <div className="sync-actions">
            <button
              className="primary"
              disabled={busy || syncing || syncStatus === "conflict"}
              onClick={() =>
                void run(syncNow, "学习记录已同步。", "同步失败，请稍后重试。")
              }
            >
              <RefreshCw size={16} />
              {syncing ? "正在同步…" : "立即同步"}
            </button>
            <button
              className="text-button"
              disabled={busy}
              onClick={() => void run(signOut, "", "退出失败，请稍后重试。")}
            >
              <LogOut size={16} />
              退出登录
            </button>
          </div>
          {syncStatus === "conflict" && (
            <button
              className="secondary sync-backup-link"
              onClick={() =>
                document.querySelector(".backup-panel")?.scrollIntoView({ behavior: "smooth" })
              }
            >
              前往下载本机备份
            </button>
          )}
          <p className="fine-print">退出后返回游客模式；此账号未同步的本机记录会保留，重新登录后可继续同步。</p>
        </>
      ) : (
        <>
          <p className="muted">
            用邮箱和密码登录后，学习记录会自动关联账号。未登录时仍可正常练习。
          </p>
          <div className="auth-tabs" aria-label="账号操作">
            <button
              type="button"
              className={mode === "login" ? "active" : ""}
              onClick={() => changeMode("login")}
            >
              登录
            </button>
            <button
              type="button"
              className={mode === "register" ? "active" : ""}
              onClick={() => changeMode("register")}
            >
              注册
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitAuth();
            }}
          >
            <label className="field-label" htmlFor="sync-email">邮箱</label>
            <input
              id="sync-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              maxLength={200}
              required
            />
            {mode !== "forgot" && (
              <>
                <label className="field-label" htmlFor="sync-password">密码</label>
                <input
                  id="sync-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  minLength={8}
                  required
                />
                <p className="fine-print">密码至少 8 位，只会提交给登录服务。</p>
              </>
            )}
            {mode === "register" && (
              <>
                <label className="field-label" htmlFor="sync-confirmation">确认密码</label>
                <input
                  id="sync-confirmation"
                  type="password"
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </>
            )}
            <button className="primary" disabled={busy} type="submit">
              {busy
                ? "正在提交…"
                : mode === "register"
                  ? "注册并登录"
                  : mode === "forgot"
                    ? "发送重设邮件"
                    : "登录并同步"}
            </button>
          </form>
          {mode === "login" && (
            <button className="text-button forgot-password" onClick={() => changeMode("forgot")}>
              忘记密码？
            </button>
          )}
          {mode === "forgot" && (
            <button className="text-button forgot-password" onClick={() => changeMode("login")}>
              返回登录
            </button>
          )}
          <p className="fine-print">首次登录会自动合并当前设备的游客记录，相同 ID 的不同内容不会被静默覆盖。</p>
        </>
      )}
      {(syncError || notice) && (
        <p className="notice" role="status">{syncError || notice}</p>
      )}
    </section>
  );
}
