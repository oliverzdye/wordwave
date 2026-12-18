import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { SpellingKeyboard } from "./SpellingKeyboard";

/** The text field preserves hardware typing, paste and caret selection. */
export function SpellingInput({
  id,
  label,
  template,
  value,
  onChange,
  onEnter,
  inputRef,
  readOnly = false,
  disabled = false,
  describedBy,
  showKeyboard = true,
}: {
  id: string;
  label: string;
  template: string;
  value: string;
  onChange: (value: string) => void;
  onEnter?: () => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  readOnly?: boolean;
  disabled?: boolean;
  describedBy?: string;
  showKeyboard?: boolean;
}) {
  const ownRef = useRef<HTMLInputElement>(null);
  const input = inputRef ?? ownRef;
  const composing = useRef(false);
  const initialCaret = useRef(value.length);
  const [selection, setSelection] = useState({ start: value.length, end: value.length });
  useLayoutEffect(() => {
    input.current?.setSelectionRange(initialCaret.current, initialCaret.current);
  }, [input]);
  const length = Math.max(template.length, value.length);
  // Keep phrase words together on narrow screens; very long words may wrap.
  const groups: number[][] = [];
  let word: number[] = [];
  for (let index = 0; index < length; index++) {
    if (/\s/.test(value[index] ?? template[index] ?? "")) {
      if (word.length) groups.push(word);
      groups.push([index]);
      word = [];
    } else word.push(index);
  }
  if (word.length) groups.push(word);
  function rememberSelection() {
    const el = input.current;
    if (el)
      setSelection({
        start: el.selectionStart ?? 0,
        end: el.selectionEnd ?? 0,
      });
  }
  function focusAt(index: number) {
    if (disabled) return;
    const position = Math.min(index, value.length);
    input.current?.focus({ preventScroll: true });
    input.current?.setSelectionRange(position, position);
    rememberSelection();
  }
  return (
    <div className="spelling-field">
      <label className="input-label" htmlFor={id}>
        {label}
      </label>
      <div
        className={"letter-editor" + (readOnly ? " is-readonly" : "")}
        onClick={() => focusAt(value.length)}
      >
        <input
          id={id}
          ref={input}
          className="letter-native-input"
          aria-describedby={describedBy}
          value={value}
          maxLength={300}
          readOnly={readOnly}
          disabled={disabled}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            onChange(e.target.value);
            rememberSelection();
          }}
          onSelect={rememberSelection}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
            rememberSelection();
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (
              !composing.current &&
              !e.nativeEvent.isComposing &&
              e.keyCode !== 229
            )
              onEnter?.();
          }}
          lang="en"
          inputMode="none"
          enterKeyHint={readOnly ? "next" : "done"}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <div className="letter-slots" aria-hidden="true">
          {groups.map((group) => (
            <span className="letter-word" key={group[0]}>
              {group.map((index) => {
                const char = value[index] ?? "";
                const guide = template[index] ?? "";
                const gap = /\s/.test(char || guide);
                const punctuation = !char && /['’.,!?()-]/.test(guide);
                const active =
                  selection.start === selection.end &&
                  index === Math.min(selection.start, length - 1);
                const selected =
                  index >= selection.start && index < selection.end;
                return (
                  <span
                    key={index}
                    className={[
                      "letter-slot",
                      gap ? "letter-space" : "",
                      punctuation ? "letter-guide" : "",
                      active ? "is-active" : "",
                      selected ? "is-selected" : "",
                      active && selection.start === length ? "caret-after" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => {
                      e.stopPropagation();
                      focusAt(index);
                    }}
                  >
                    {char || (punctuation ? guide : "")}
                  </span>
                );
              })}
            </span>
          ))}
        </div>
      </div>
      {showKeyboard && (
        <SpellingKeyboard
          template={template}
          position={selection.start}
          inputRef={input}
          value={value}
          onChange={onChange}
          onSelectionChange={rememberSelection}
          disabled={disabled || readOnly}
        />
      )}
    </div>
  );
}
