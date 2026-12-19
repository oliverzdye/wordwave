import { CheckCircle2, Lightbulb, Volume2 } from "lucide-react";
import type { Entry } from "../../content/types";
import type { Attempt } from "../../learning/types";
import { feedbackCopy } from "../../learning/encouragement";
import { canPlayWord } from "../../learning/word-audio";
import { AnswerCelebration } from "../rewards/AnswerCelebration";
import { SyllableCard } from "./SyllableCard";
export function AnswerFeedback({
  entry,
  attempt,
  revealed,
  combo,
  partOfSpeech = entry.partOfSpeech,
  retryCorrect = false,
  onSpeak,
}: {
  entry: Entry;
  attempt: Attempt;
  revealed: boolean;
  combo: number;
  /** 来源词表没有词性时，由调用方传入跨词库补齐的结果。 */
  partOfSpeech?: string;
  retryCorrect?: boolean;
  onSpeak?: () => void;
}) {
  const correct =
    retryCorrect ||
    attempt.correctness === "correct" ||
    attempt.outcome === "independent";
  const copy = retryCorrect
    ? {
        title: "这次拼对了！",
        subtitle: "你自己找到了正确的拼法。",
        tone: "perfect" as const,
        reward: attempt.outcome === "assisted" ? 3 : 0,
      }
    : feedbackCopy(attempt, combo);
  const celebrationTone =
    attempt.outcome === "independent" &&
    copy.reward > 0 &&
    (copy.tone === "perfect" ||
      copy.tone === "combo" ||
      copy.tone === "combo-max")
      ? copy.tone
      : null;
  return (
    <section
      className={
        "feedback " +
        (correct ? "correct" : "helped") +
        " feedback-" +
        copy.tone
      }
      aria-live="polite"
    >
      {celebrationTone && (
        <AnswerCelebration
          combo={combo}
          reward={copy.reward}
          tone={celebrationTone}
        />
      )}
      <div className="feedback-heading">
        <div className="feedback-title">
          {correct ? <CheckCircle2 size={20} /> : <Lightbulb size={20} />}
          <strong>{copy.title}</strong>
        </div>
        {!revealed && canPlayWord(entry.english, entry.audioUrl) && (
          <button
            className="icon-button"
            aria-label="朗读正确答案"
            type="button"
            onClick={() => onSpeak?.()}
          >
            <Volume2 size={18} />
          </button>
        )}
      </div>
      {revealed && <p className="answer-word" lang="en">{entry.english}</p>}
      {revealed && (entry.phonetic || partOfSpeech) && (
        <p className="word-meta">
          {partOfSpeech && <span className="pos-chip">{partOfSpeech}</span>}
          {entry.phonetic && (
            <span className="phonetic">{entry.phonetic}</span>
          )}
        </p>
      )}
      {revealed && <SyllableCard word={entry.english} audioUrl={entry.audioUrl} />}
      {attempt.outcome === "incorrect" && !retryCorrect && (
        <p>
          你的拼写：
          <span className="typed-answer">
            {[...attempt.answer].map((c, i) => (
              <span
                key={i}
                className={
                  revealed &&
                  c.toLowerCase() !== entry.english[i]?.toLowerCase()
                    ? "letter-error"
                    : ""
                }
              >
                {c}
              </span>
            ))}
          </span>
        </p>
      )}
      <small>
        {copy.subtitle}
      </small>
      {copy.reward > 0 && (
        <span className="feedback-reward" aria-label={`本题奖励 ${copy.reward} XP`}>
          +{copy.reward} XP
        </span>
      )}
    </section>
  );
}
