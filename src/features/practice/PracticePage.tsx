import { enableAudio, playSuccessSound } from "../../learning/success-sound";
import { canPlayWord, playWord, stopWordAudio } from "../../learning/word-audio";
import { useEffectEvent, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Lightbulb,
  Eye,
  EyeOff,
  Volume2,
} from "lucide-react";
import type { Lexicon } from "../../content/types";
import type { Attempt, Session } from "../../learning/types";
import { evaluateAnswer } from "../../content/teaching";
import { readDraft, writeDraft, clearDraft, readAnswerReveal, writeAnswerReveal } from "./draft";
import { reduceSession } from "../../learning/session";
import { localDate } from "../../learning/review";
import { userMessage } from "../../app/messages";
import { AnswerFeedback } from "./AnswerFeedback";
import { SpellingInput } from "./SpellingInput";
import { computeCombo } from "../../learning/rewards";
import { ComboBadge } from "../rewards/ComboBadge";
import { canRevealAnswer } from "../../learning/encouragement";
import { preloadWord } from "../../learning/recordings";
import { partOfSpeechFor } from "../../content/part-of-speech";
import { usePartOfSpeechIndex } from "../../app/usePartOfSpeech";

type PracticeProps = {
  session: Session;
  lexicon: Lexicon;
  onSave: (s: Session, a?: Attempt) => Promise<void>;
  onExit: () => void;
  onDraft?: (
    index: number,
    draft: NonNullable<Session["draft"]>,
  ) => Promise<unknown>;
  onReinforce?: (entryId: string) => Promise<unknown>;
};

export function PracticePage(props: PracticeProps) {
  // Each new card starts with fresh input and a hidden answer, before paint.
  return (
    <PracticeCard
      key={props.session.id + ":" + props.session.index}
      {...props}
    />
  );
}

function PracticeCard({
  session,
  lexicon,
  onSave,
  onExit,
  onDraft,
  onReinforce,
}: PracticeProps) {
  const posIndex = usePartOfSpeechIndex();
  const [answer, setAnswer] = useState(() => readDraft(session)?.answer ?? "");
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState(
    () =>
      readDraft(session)?.retry ??
      (session.answers[session.index]?.outcome === "incorrect"
        ? session.answers[session.index].answer
        : ""),
  );
  const [retryMessage, setRetryMessage] = useState("");
  const [retryCorrect, setRetryCorrect] = useState(false);
  const [revealed, setRevealed] = useState(() => readAnswerReveal(session));
  const [success, setSuccess] = useState(false);
  const edited = useRef(false);
  const [composing, setComposing] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const pendingDraft = useRef<NonNullable<Session["draft"]> | undefined>(
    undefined,
  );
  const draftWriter = useRef(onDraft);
  draftWriter.current = onDraft;
  useEffect(() => {
    const timer = setTimeout(() => {
      if (pendingDraft.current)
        void draftWriter
          .current?.(session.index, pendingDraft.current)
          .catch(() => setMessage("输入暂未保存，请保持页面打开。"));
      pendingDraft.current = undefined;
    }, 180);
    return () => clearTimeout(timer);
  }, [answer, retry, session.index]);
  useEffect(
    () => () => {
      if (pendingDraft.current)
        void draftWriter
          .current?.(session.index, pendingDraft.current)
          .catch(() => {});
    },
    [session.index],
  );
  function remember(a: string, r: string) {
    pendingDraft.current = writeDraft(session, a, r);
  }

  const input = useRef<HTMLInputElement>(null);
  const retryInput = useRef<HTMLInputElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const focusedStage = useRef("");
  const entry = lexicon.entries.find(
    (e) => e.id === session.queue[session.index],
  );
  const attempt = session.answers[session.index];
  const partOfSpeech = partOfSpeechFor(entry, posIndex);
  useEffect(() => {
    if (busy) return;
    const stage = session.phase + ":" + (attempt?.outcome ?? "");
    if (focusedStage.current === stage) return;
    focusedStage.current = stage;
    // Keep the touch viewport steady when a question or feedback appears.
    if (window.matchMedia?.("(pointer: coarse)").matches) return;
    if (session.phase === "answering") input.current?.focus();
    else if (attempt?.outcome === "independent") next.current?.focus();
    else retryInput.current?.focus();
  }, [session.phase, attempt?.outcome, busy]);
  // Auto-check only a fresh edit of the complete target. Restoring a draft,
  // looking at the answer, or typing the start of a longer word never submits.
  const autoCheck = useEffectEvent(() => {
    if (session.phase === "answering") void submit();
    else void checkRetry();
  });
  useEffect(() => {
    if (!entry || !edited.current || composing || busy || success || revealed) return;
    const value = session.phase === "answering" ? answer : retry;
    if (!evaluateAnswer(entry, value).targetMatched) return;
    if (value.trim().length < entry.english.trim().length) return;
    const timer = setTimeout(autoCheck, 380);
    return () => clearTimeout(timer);
  }, [answer, retry, entry, busy, session.phase, revealed, success, composing]);

  useEffect(() => {
    preloadWord(entry?.english);
  }, [entry?.english]);

  const goNext = useEffectEvent(() => advance());
  useEffect(() => {
    let cancelled = false;
    let nextTimer: ReturnType<typeof setTimeout>;
    if (success && entry && session.phase === "feedback") {
      playSuccessSound();
      const started = Date.now();
      const speechTimer = setTimeout(async () => {
        await playWord(entry.english, true);
        if (!cancelled)
          nextTimer = setTimeout(goNext, Math.max(300, 1550 - (Date.now() - started)));
      }, 220);
      return () => {
        cancelled = true;
        clearTimeout(speechTimer);
        clearTimeout(nextTimer);
        stopWordAudio();
      };
    }
    return () => stopWordAudio();
  }, [success, entry?.english, session.phase]);

  if (!entry)
    return (
      <div className="empty-state">
        <h2>当前词条暂时无法加载</h2>
        <p>请回到词库，联网重新打开这本词表。</p>
        <button onClick={onExit}>返回词库</button>
      </div>
    );

  async function save(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(userMessage(e, "这次作答还没保存成功，请再试一次。"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function submit(reveal = false) {
    if (!entry || session.phase !== "answering") return;
    edited.current = false;
    const raw = reveal ? entry.english : answer;
    const { grade, targetMatched } = evaluateAnswer(entry, raw);
    if (grade === "empty") {
      setMessage("先试着拼一拼，再检查吧。");
      if (!window.matchMedia?.("(pointer: coarse)").matches)
        input.current?.focus({ preventScroll: true });
      return;
    }
    await save(async () => {
      const base = reveal ? reduceSession(session, { type: "hint" }) : session;
      const a: Attempt = {
        id: session.id + ":" + session.index,
        sessionId: session.id,
        entryId: entry.id,
        lexiconId: lexicon.id,
        contentVersion: lexicon.contentVersion,
        answeredAt: new Date().toISOString(),
        localDate: localDate(),
        outcome:
          grade === "incorrect"
            ? "incorrect"
            : base.assisted || !targetMatched
              ? "assisted"
              : "independent",
        correctness: reveal
          ? "unanswered"
          : grade === "correct"
            ? "correct"
            : "incorrect",
        help: reveal ? "answer" : session.assisted ? "initial" : "none",
        targetMatched,
        answer: raw,
      };
      const updated = reduceSession(base, { type: "submit", attempt: a });
      await onSave(updated, updated.answers.at(-1));
      if (!reveal && grade === "correct" && targetMatched) setSuccess(true);
      setRevealed(true);
      writeAnswerReveal(session, true);
      if (!reveal && grade === "incorrect") {
        setRetry(raw);
        remember(raw, raw);
      }
    });
  }
  function advance() {
    if (lock.current || session.phase !== "feedback") return;
    setSuccess(false);
    void save(async () => {
      await onSave(reduceSession(session, { type: "next" }));
      pendingDraft.current = undefined;
      clearDraft(session);
    });
  }
  async function checkRetry() {
    if (!entry || busy || revealed) return;
    edited.current = false;
    const { grade, targetMatched } = evaluateAnswer(entry, retry);
    if (grade === "correct" && targetMatched) {
      await save(async () => {
        await onReinforce?.(entry.id);
        setRetryCorrect(true);
        setSuccess(true);
        setRetryMessage("漂亮！把这个词救回来了！");
      });
      next.current?.focus();
    } else
      setRetryMessage(
        grade === "correct"
          ? "这个表达也对，再试试本卡的写法。"
          : grade === "empty"
            ? "先填上你记得的字母吧。"
            : "还差一点，可以再试试，也可以查看答案。",
      );
  }

  function toggleAnswer() {
    if (session.phase === "answering") void submit(true);
    else {
      setRevealed(!revealed);
      writeAnswerReveal(session, !revealed);
      if (revealed) {
        setRetry("");
        setRetryMessage("");
        remember(answer, "");
        if (!window.matchMedia?.("(pointer: coarse)").matches)
          setTimeout(() => retryInput.current?.focus({ preventScroll: true }), 0);
      }
    }
  }

  const combo = computeCombo(session);
  return (
    <div
      className="practice-shell"
      onPointerDownCapture={enableAudio}
      onTouchEndCapture={enableAudio}
      onKeyDownCapture={enableAudio}
      onCompositionStart={() => setComposing(true)}
      onCompositionEnd={() => setComposing(false)}
    >
      <div className="practice-top">
        <button className="back-link" onClick={onExit}>
          <ArrowLeft size={16} /> 稍后继续
        </button>
        <span>{lexicon.title}</span>
        <ComboBadge current={combo.current} />
        <strong>
          {session.index + 1}
          <span className="muted"> / {session.queue.length}</span>
        </strong>
      </div>
      <div
        className="progress-track"
        role="progressbar"
        aria-label="本轮进度"
        aria-valuemin={0}
        aria-valuemax={session.queue.length}
        aria-valuenow={session.index}
      >
        <span
          style={{ width: (session.index / session.queue.length) * 100 + "%" }}
        />
      </div>
      <section className="practice-card">
        <p className="eyebrow">
          看中文，拼英文
        </p>
        <h1>{entry.chinese}</h1>
        {partOfSpeech && <p className="practice-pos">{partOfSpeech}</p>}
        {revealed && entry.context && (
          <p className="context">{entry.context}</p>
        )}
        {(session.phase === "answering" ||
          attempt?.outcome === "independent") && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (session.phase === "answering") void submit();
            }}
          >
            <SpellingInput
              id="answer"
              label="输入英文"
              template={
                attempt?.outcome === "independent"
                  ? attempt.answer
                  : entry.english
              }
              inputRef={input}
              value={
                attempt?.outcome === "independent" ? attempt.answer : answer
              }
              readOnly={busy || session.phase === "feedback"}
              showKeyboard={session.phase === "answering"}
              onChange={(value) => {
                edited.current = true;
                setAnswer(value);
                remember(value, retry);
                setMessage("");
              }}
              onEnter={() => {
                if (session.phase === "feedback") advance();
                else void submit();
              }}
              describedBy={
                session.phase === "answering" ? "answer-help" : undefined
              }
            />
            {session.phase === "answering" && (
              <>
                <p className="input-help" id="answer-help">
                  {session.assisted
                    ? `首字母提示：${entry.english[0]} · 试着把它拼完整。`
                    : /[^a-zA-Z]/.test(entry.english)
                      ? "一个格子一个字母，空格和标点也要输入哦。"
                      : "拼对后会自动进入下一题。"}
                </p>
                <button
                  className="primary check-button"
                  type="submit"
                  disabled={busy}
                >
                  {busy ? "正在保存…" : "检查拼写"}
                  <ArrowRight size={18} />
                </button>
              </>
            )}
          </form>
        )}
        {message && (
          <p role="alert" className="form-error">
            {message}
          </p>
        )}
        {attempt && (
          <>
            <AnswerFeedback
              entry={entry}
              attempt={attempt}
              revealed={revealed}
              combo={combo.current}
              partOfSpeech={partOfSpeech}
              retryCorrect={retryCorrect}
              onSpeak={() => void playWord(entry.english)}
            />
            {attempt.outcome !== "independent" && !revealed && !retryCorrect && (
              <form
                className="retry-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void checkRetry();
                }}
              >
                <SpellingInput
                  id="retry"
                  label="再拼一次"
                  template={entry.english}
                  inputRef={retryInput}
                  value={retry}
                  readOnly={busy}
                  onChange={(value) => {
                    edited.current = true;
                    setRetry(value);
                    remember(answer, value);
                    setRetryMessage("");
                  }}
                  onEnter={() => void checkRetry()}
                />
                <button
                  type="submit"
                  className="secondary check-button"
                  disabled={busy}
                >
                  再检查
                </button>
                <span role="status">{retryMessage}</span>
              </form>
            )}
          </>
        )}
        <div className="practice-actions">
          <div className="hint-actions">
            {session.phase === "answering" && (
              <button
                type="button"
                disabled={busy || session.assisted}
                onClick={() =>
                  void save(async () => {
                    await onSave(reduceSession(session, { type: "hint" }));
                    void playWord(entry.english);
                  })
                }
              >
                <Lightbulb size={16} />
                给我一点提示
              </button>
            )}
            {session.phase === "answering" &&
              session.assisted &&
              canPlayWord(entry.english) && (
                <button
                  type="button"
                  aria-label="朗读单词"
                  onClick={() => void playWord(entry.english)}
                >
                  <Volume2 size={16} />
                  朗读单词
                </button>
              )}
            {canRevealAnswer(attempt) && !retryCorrect && !success && (
              <button type="button" disabled={busy} onClick={toggleAnswer}>
                {revealed ? <EyeOff size={16} /> : <Eye size={16} />}
                {revealed ? "收起答案，再拼一次" : "查看答案"}
              </button>
            )}
          </div>
          {attempt && (
            <button
              ref={next}
              type="button"
              className="primary check-button next-card"
              disabled={busy}
              onClick={advance}
            >
              {session.index + 1 === session.queue.length
                ? "看看本轮收获"
                : "下一词"}
              <ArrowRight size={18} />
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
