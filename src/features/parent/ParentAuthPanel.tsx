import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  LogOut,
  UserRound,
  UsersRound,
} from "lucide-react";
import { useWords } from "../../app/AppProvider";
import { userMessage } from "../../app/messages";
import { routes } from "../../app/routes";
import "./account.css";

type Mode = "login" | "register";

const studentLabel = (student: { nickName: string; unit?: number | null }) =>
  `${student.nickName}${student.unit ? ` · Stage ${student.unit}` : ""}`;

/**
 * 「我的」顶部的账号区：未登录时显示游客身份卡并进入独立登录页，
 * 已登录时显示用户身份卡和当前学员入口。
 */
export function AccountHome() {
  const {
    parentUser,
    parentStudents,
    parentStudentId,
    go,
    syncError,
    retryParentSync,
  } = useWords();
  const [retrying, setRetrying] = useState(false);

  if (!parentUser) {
    return (
      <div className="account-home">
        <section className="account-group" aria-label="用户账号">
          <div className="account-identity">
            <span className="account-avatar" aria-hidden="true">
              <UserRound size={24} />
            </span>
            <div className="account-summary-text">
              <p className="account-name">游客模式</p>
              <p className="account-meta">记录保存在本机</p>
            </div>
            <button
              type="button"
              className="account-login-toggle"
              onClick={() => go(routes.parentAccount)}
            >
              登录 / 注册
            </button>
          </div>
        </section>
      </div>
    );
  }

  const student =
    parentStudents.find((item) => item.id === parentStudentId) ??
    parentStudents[0];
  const phone = parentUser.phone?.replace(/(\d{3})\d+(\d{4})$/, "$1****$2");

  return (
    <div className="account-home">
      <section className="account-group" aria-label="用户账号">
        <div className="account-identity">
          <span className="account-avatar" aria-hidden="true">
            <UserRound size={24} />
          </span>
          <div className="account-summary-text">
            <p className="account-name">
              {parentUser.nickName?.replace(/(\d{3})\d+(\d{4})$/, "$1****$2") ||
                "我的账号"}
            </p>
            <p className="account-meta">{phone || "手机号登录"}</p>
          </div>
        </div>
        <button
          type="button"
          className="account-row"
          onClick={() => go(routes.accountStudents)}
        >
          <UsersRound size={18} aria-hidden="true" />
          <span className="account-row-label">当前学员</span>
          <span className="account-row-value">
            {student ? studentLabel(student) : "未关联学员"}
          </span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </section>
      {syncError && (
        <div className="account-retry">
          <span role="status">{retrying ? "正在同步…" : syncError}</span>
          <button
            type="button"
            className="secondary"
            disabled={retrying}
            onClick={() => {
              setRetrying(true);
              void retryParentSync()
                .catch(() => {
                  // The provider updates syncError with the relevant safe message.
                })
                .finally(() => setRetrying(false));
            }}
          >
            重新同步
          </button>
        </div>
      )}
    </div>
  );
}

export function AccountLogout() {
  const { parentUser, parentSignOut } = useWords();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  if (!parentUser) return null;

  return (
    <div className="account-home">
      <section className="account-group" aria-label="登录状态">
        <button
          type="button"
          className="account-row account-row-danger"
          disabled={busy}
          onClick={() => {
            if (busy) return;
            setBusy(true);
            setNotice("");
            void parentSignOut()
              .catch((error) =>
                setNotice(userMessage(error, "退出失败，请稍后重试。")),
              )
              .finally(() => setBusy(false));
          }}
        >
          <LogOut size={18} aria-hidden="true" />
          <span className="account-row-label">退出登录</span>
        </button>
      </section>
      {notice && (
        <p className="account-caption" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}

export function AuthPage() {
  const { parentUser, parentSendCode, parentSignIn, parentCheckRegister, go } =
    useWords();
  const [mode, setMode] = useState<Mode>("login");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [nickName, setNickName] = useState("");
  const [pending, setPending] = useState<"code" | "submit" | null>(null);
  const busy = pending !== null;
  const [registration, setRegistration] = useState<
    "checking" | "open" | "closed" | "retry"
  >("checking");
  const [retry, setRetry] = useState(0);
  const blocked = mode === "register" && registration !== "open";
  const [notice, setNotice] = useState("");
  const [invalid, setInvalid] = useState<"phone" | "code" | "request" | null>(
    null,
  );
  const [countdown, setCountdown] = useState(0);
  const phoneInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!countdown) return;
    const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  useEffect(() => {
    if (parentUser) go(routes.progress);
  }, [parentUser, go]);

  useEffect(() => {
    setNotice("");
    setInvalid(null);
    if (mode !== "register") return;
    setRegistration("checking");
    let live = true;
    void parentCheckRegister()
      .then((allowed) => {
        if (live) setRegistration(allowed ? "open" : "closed");
      })
      .catch(() => {
        if (live) setRegistration("retry");
      });
    return () => {
      live = false;
    };
  }, [mode, parentCheckRegister, retry]);

  async function perform(
    kind: "code" | "submit",
    action: () => Promise<void>,
    failure = "操作未完成，请重试。",
  ) {
    if (busy || blocked) return;
    setPending(kind);
    setNotice("");
    setInvalid(null);
    try {
      await action();
    } catch (error) {
      setInvalid("request");
      setNotice(userMessage(error, failure));
    } finally {
      setPending(null);
    }
  }

  function validatePhone() {
    if (/^1\d{10}$/.test(phone.trim())) return true;
    setInvalid("phone");
    setNotice("请输入 11 位手机号。");
    phoneInput.current?.focus();
    return false;
  }

  function sendCode() {
    if (!validatePhone()) return;
    void perform("code", async () => {
      await parentSendCode(phone.trim());
      setCountdown(60);
      setNotice("验证码已发送，请查收短信。");
      codeInput.current?.focus();
    });
  }

  function submit() {
    if (!validatePhone()) return;
    if (!/^\d{4,8}$/.test(code.trim())) {
      setInvalid("code");
      setNotice("请输入短信中的 4 至 8 位数字验证码。");
      codeInput.current?.focus();
      return;
    }
    void perform("submit", async () => {
      await parentSignIn(phone.trim(), code.trim(), {
        ...(mode === "register" && nickName.trim()
          ? { nickName: nickName.trim() }
          : {}),
      });
    });
  }

  if (parentUser) return null;

  return (
    <div className="account-subpage-inner">
      <header className="subpage-bar">
        <button
          type="button"
          className="subpage-back"
          aria-label="返回我的"
          onClick={() => go(routes.progress)}
        >
          <ArrowLeft size={18} />
        </button>
        <h1 className="subpage-title">
          {mode === "login" ? "登录用户账号" : "注册用户账号"}
        </h1>
      </header>

      <section className="account-auth" aria-label="用户账号">
        <div className="account-auth-tabs" role="group" aria-label="账号操作">
          <button
            type="button"
            aria-pressed={mode === "login"}
            disabled={busy}
            className={mode === "login" ? "active" : ""}
            onClick={() => setMode("login")}
          >
            登录
          </button>
          <button
            type="button"
            aria-pressed={mode === "register"}
            disabled={busy}
            className={mode === "register" ? "active" : ""}
            onClick={() => setMode("register")}
          >
            注册
          </button>
        </div>
        {blocked ? (
          <div className="account-availability">
            <p role="status">
              {registration === "closed"
                ? "暂未开放注册，请使用已有手机号登录。"
                : registration === "retry"
                  ? "暂时无法确认能否注册，请重试。"
                  : "正在确认能否注册…"}
            </p>
            {registration === "retry" && (
              <button
                type="button"
                className="secondary"
                onClick={() => setRetry(retry + 1)}
              >
                重试
              </button>
            )}
          </div>
        ) : (
          <form
            noValidate
            aria-busy={busy}
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <div className="account-auth-field">
              <label htmlFor="parent-phone">手机号</label>
              <input
                id="parent-phone"
                ref={phoneInput}
                readOnly={busy}
                aria-invalid={invalid === "phone"}
                aria-describedby={
                  invalid === "phone" ? "auth-notice" : undefined
                }
                type="tel"
                inputMode="numeric"
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  setNotice("");
                  setInvalid(null);
                  setCode("");
                }}
                placeholder="11 位手机号"
                autoComplete="tel"
                maxLength={11}
                required
              />
            </div>
            {mode === "register" && (
              <div className="account-auth-field">
                <label htmlFor="parent-nickname">昵称</label>
                <input
                  id="parent-nickname"
                  readOnly={busy}
                  value={nickName}
                  onChange={(event) => setNickName(event.target.value)}
                  placeholder="可选"
                  maxLength={40}
                />
              </div>
            )}
            <div className="account-auth-field">
              <label htmlFor="parent-code">验证码</label>
              <div className="account-auth-code">
                <input
                  id="parent-code"
                  ref={codeInput}
                  readOnly={busy}
                  aria-invalid={invalid === "code"}
                  aria-describedby={
                    invalid === "code" ? "auth-notice" : undefined
                  }
                  type="text"
                  inputMode="numeric"
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value);
                    if (invalid !== "phone") {
                      setInvalid(null);
                      setNotice("");
                    }
                  }}
                  placeholder="短信验证码"
                  autoComplete="one-time-code"
                  maxLength={8}
                  required
                />
                <button
                  className="secondary"
                  type="button"
                  disabled={busy || countdown > 0}
                  onClick={sendCode}
                >
                  {pending === "code"
                    ? "发送中…"
                    : countdown > 0
                      ? `${countdown} 秒后重发`
                      : "获取验证码"}
                </button>
              </div>
            </div>
            {mode === "login" && (
              <p className="account-meta">
                未注册的手机号首次登录时将自动创建账号。
              </p>
            )}
            <button
              className="primary account-auth-submit"
              disabled={busy}
              type="submit"
            >
              {pending === "submit"
                ? "正在提交…"
                : mode === "register"
                  ? "注册并同步"
                  : "登录并同步"}
            </button>
          </form>
        )}
        {notice && (
          <p
            id="auth-notice"
            className="account-message"
            role={invalid ? "alert" : "status"}
          >
            {notice}
          </p>
        )}
      </section>
    </div>
  );
}

export function AccountStudentsPage() {
  const {
    parentUser,
    parentStudents,
    parentStudentId,
    parentSelectStudent,
    go,
  } = useWords();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");

  async function select(studentId: number) {
    if (busyId !== null) return;
    setBusyId(studentId);
    setNotice("");
    try {
      await parentSelectStudent(studentId);
      setNotice("已切换学员。");
    } catch (error) {
      setNotice(userMessage(error, "切换失败，请重试。"));
    } finally {
      setBusyId(null);
    }
  }

  const selected = parentStudents.find((item) => item.id === parentStudentId);

  return (
    <div className="account-subpage-inner">
      <header className="subpage-bar">
        <button
          type="button"
          className="subpage-back"
          aria-label="返回我的"
          onClick={() => go(routes.progress)}
        >
          <ArrowLeft size={18} />
        </button>
        <h1 className="subpage-title">选择学员档案</h1>
      </header>

      {parentUser ? (
        <>
          <p className="account-meta">选择要学习的学员，同步进度与词库</p>
          <div className="student-list">
            {parentStudents.map((student) => {
              const active = student.id === parentStudentId;
              return (
                <button
                  type="button"
                  key={student.id}
                  className={`student-card${active ? " selected" : ""}`}
                  aria-pressed={active}
                  disabled={busyId !== null}
                  onClick={() => void select(student.id)}
                >
                  <span className="student-avatar" aria-hidden="true">
                    {student.avatar ? (
                      <img
                        src={student.avatar}
                        alt=""
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <UserRound size={24} />
                    )}
                  </span>
                  <span className="student-detail">
                    <strong>{student.nickName}</strong>
                    <span className="student-meta">
                      {[
                        student.age ? `${student.age} 岁` : null,
                        student.unit ? `Stage ${student.unit}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "学员档案"}
                    </span>
                  </span>
                  {active && <Check size={18} aria-label="当前学员" />}
                </button>
              );
            })}
          </div>
          {!parentStudents.length && (
            <p className="account-meta">当前账号还没有关联学员。</p>
          )}
          {notice && (
            <p className="notice" role="status">
              {notice}
            </p>
          )}
          <button
            className="primary account-enter"
            disabled={busyId !== null}
            onClick={() => go(selected ? routes.today : routes.progress)}
          >
            {selected ? `以 ${selected.nickName} 的身份开始学习` : "返回我的"}
          </button>
        </>
      ) : (
        <>
          <p className="account-meta">请先登录用户账号，再选择学员档案。</p>
          <button
            className="primary account-enter"
            onClick={() => go(routes.progress)}
          >
            返回我的
          </button>
        </>
      )}
    </div>
  );
}
