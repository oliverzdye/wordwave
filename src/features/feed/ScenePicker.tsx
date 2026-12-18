import { Check, Moon, Sun } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import {
  AmbientArt,
  ambientScenes,
  applyTheme,
  readFeedAppearance,
  type FeedAppearance,
} from "./AmbientArt";
import { IllustrationArt, previewIllustration } from "./IllustrationArt";

const modes = [
  { id: "illustration", title: "漫画", detail: "跟着单词换画面" },
  { id: "ambient", title: "沉浸背景", detail: "在同一个场景里刷词" },
] as const;

export function ScenePicker({
  current,
  onSave,
  onBack,
}: {
  current: FeedAppearance;
  onSave: (appearance: FeedAppearance) => void;
  onBack: () => void;
}) {
  const [selected, setSelected] = useState(current);

  const theme = selected.theme ?? "night";
  useLayoutEffect(() => {
    applyTheme(theme);
    // Back, cancel and save all restore the last committed choice.
    return () => applyTheme(readFeedAppearance().theme);
  }, [theme]);

  return (
    <section className="scene-picker" aria-labelledby="scene-picker-title">
      <div className="scene-picker-scroll">
        <header className="scene-picker-heading">
          <h1 className="polly-title" id="scene-picker-title">
            刷词外观
          </h1>
        </header>
        <h2 className="appearance-heading">显示模式</h2>
        <div className="theme-switch" role="group" aria-label="显示模式">
          <button
            type="button"
            aria-pressed={theme === "day"}
            onClick={() => setSelected({ ...selected, theme: "day" })}
          >
            <Sun size={18} aria-hidden="true" />
            日间
          </button>
          <button
            type="button"
            aria-pressed={theme === "night"}
            onClick={() => setSelected({ ...selected, theme: "night" })}
          >
            <Moon size={17} aria-hidden="true" />
            夜间
          </button>
        </div>
        <p className="theme-note">应用后，刷词、探索、练习和我的都会切换。</p>
        <h2 className="appearance-heading">刷词背景</h2>
        <div className="appearance-options" role="group" aria-label="刷词外观">
          {modes.map(({ id, title, detail }) => (
            <button
              key={id}
              type="button"
              className="appearance-option"
              aria-label={title}
              aria-describedby={`appearance-${id}-detail`}
              aria-pressed={id === selected.mode}
              onClick={() => setSelected({ ...selected, mode: id })}
            >
              <span className="scene-preview" aria-hidden="true">
                {id === "illustration" ? (
                  <IllustrationArt key="preview" {...previewIllustration} />
                ) : (
                  <AmbientArt scene={selected.scene} />
                )}
                <span className="appearance-example">
                  <strong lang="en">school</strong>
                  <small>学校</small>
                </span>
              </span>
              <span className="appearance-option-name">
                {title}
                {id === selected.mode && <Check size={14} aria-hidden="true" />}
              </span>
              <small id={`appearance-${id}-detail`}>{detail}</small>
            </button>
          ))}
        </div>
        {selected.mode === "ambient" && (
          <div className="scene-options" role="group" aria-label="背景场景">
            {ambientScenes.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                className="scene-option"
                aria-pressed={id === selected.scene}
                onClick={() => setSelected({ ...selected, scene: id })}
              >
                <img
                  src={`/feed/ambient/thumb/${id}.webp`}
                  alt=""
                  width="256"
                  height="384"
                  loading="lazy"
                />
                <span>{label}</span>
                {id === selected.scene && (
                  <Check size={14} aria-hidden="true" />
                )}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="scene-picker-actions">
        <button type="button" className="secondary" onClick={onBack}>
          取消
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => onSave(selected)}
        >
          应用外观
        </button>
      </div>
    </section>
  );
}
