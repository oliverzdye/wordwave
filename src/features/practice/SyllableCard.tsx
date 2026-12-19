import { useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import { getPronunciation } from "../../content/pronunciation";
import {
  canPlayWord,
  playWord,
  stopWordAudio,
} from "../../learning/word-audio";

export function WordAudioButtons({
  word,
  audioUrl,
  onPlayed,
}: {
  word: string;
  audioUrl?: string;
  onPlayed?: () => void | Promise<void>;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => () => stopWordAudio(), [word, audioUrl]);
  async function play() {
    setBusy(true);
    try {
      if (await playWord(word, audioUrl)) {
        setError("");
        await onPlayed?.();
      } else
        setError("暂时播放不了，请检查浏览器朗读功能和设备声音设置后重试。");
    } catch {
      setError("这次操作还没保存，请再试一次。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="word-audio">
      {canPlayWord(word, audioUrl) ? (
        <div className="audio-actions">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            aria-label="朗读正确答案"
            onClick={() => void play()}
          >
            <Volume2 size={18} />
            听单词
          </button>
        </div>
      ) : (
        <p className="muted">此设备暂时无法朗读，可以先看拼写巩固。</p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function SyllableCard({
  word,
  audioUrl,
  audio = true,
}: {
  word: string;
  audioUrl?: string;
  audio?: boolean;
}) {
  const pronunciation = getPronunciation(word);
  let offset = 0;
  return (
    <section className="syllable-card" aria-label="音节记忆">
      <div className="syllable-heading">
        <span>听一听，分块记</span>
        <small>
          {pronunciation
            ? `${pronunciation.syllables.length} 个音节`
            : "整词记忆"}
        </small>
      </div>
      {pronunciation ? (
        <div
          className="syllable-parts"
          aria-label={`${word}，${pronunciation.syllables.length} 个音节`}
          lang="en"
        >
          {pronunciation.syllables.map((part, index) => {
            const display = word.slice(offset, offset + part.length);
            offset += part.length;
            return (
              <span className="syllable-unit" key={index}>
                {index > 0 && (
                  <span className="syllable-dot" aria-hidden="true">
                    ·
                  </span>
                )}
                <span
                  className={
                    index === pronunciation.stress &&
                    pronunciation.syllables.length > 1
                      ? "syllable-stressed"
                      : ""
                  }
                >
                  {display}
                </span>
              </span>
            );
          })}
        </div>
      ) : (
        <p className="muted">先听完整单词，记住它的拼写。</p>
      )}
      {pronunciation && pronunciation.syllables.length > 1 && (
        <p className="syllable-note">
          加深的这一块读得更重。跟着整词发音读一读。
        </p>
      )}
      {pronunciation?.tip && (
        <p className="syllable-tip">{pronunciation.tip}</p>
      )}
      {audio && <WordAudioButtons word={word} audioUrl={audioUrl} />}
    </section>
  );
}
