import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { ArrowBigUp, Delete } from "lucide-react";

const letterRows = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const symbolRows = ["1234567890", "@#$%&*+=_", '():;"[]'];

const keyboardKey = "wordwave:keyboard";

function initialMode() {
  try {
    const saved = localStorage.getItem(keyboardKey);
    if (saved) return saved === "choices";
  } catch {
    // Storage is optional.
  }
  return !!window.matchMedia?.("(pointer: coarse)").matches;
}

export function letterChoices(target: string) {
  const alphabet = /[A-Z]/.test(target)
    ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    : /[0-9]/.test(target)
      ? "0123456789"
      : "abcdefghijklmnopqrstuvwxyz";
  const pool = [...alphabet].filter((letter) => letter !== target);
  const keys = [target];
  while (keys.length < 5) {
    const index = Math.floor(Math.random() * pool.length);
    keys.push(pool.splice(index, 1)[0]);
  }
  const index = Math.floor(Math.random() * keys.length);
  [keys[0], keys[index]] = [keys[index], keys[0]];
  return keys;
}

export function SpellingKeyboard({
  template,
  position,
  inputRef,
  value,
  onChange,
  onSelectionChange,
  disabled,
}: {
  template: string;
  position: number;
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSelectionChange?: () => void;
  disabled: boolean;
}) {
  const [guided, setGuided] = useState(initialMode);
  const target = template[position];
  const choices = useMemo(
    () => (target ? letterChoices(target) : []),
    [target, position, template],
  );
  function toggleMode() {
    setGuided(!guided);
    try {
      localStorage.setItem(keyboardKey, guided ? "full" : "choices");
    } catch {
      // Keep this card usable without storage.
    }
  }
  const [uppercase, setUppercase] = useState(false);
  const [symbols, setSymbols] = useState(false);
  const pendingCaret = useRef<number | null>(null);

  useLayoutEffect(() => {
    const caret = pendingCaret.current;
    pendingCaret.current = null;
    if (caret === null) return;
    inputRef.current?.setSelectionRange(caret, caret);
    onSelectionChange?.();
  }, [value, inputRef, onSelectionChange]);

  function edit(character: string) {
    const input = inputRef.current;
    if (!input || input.disabled || input.readOnly) return;

    const start = input.selectionStart ?? value.length;
    const end = input.selectionEnd ?? start;
    const from =
      character === "" && start === end ? Math.max(0, start - 1) : start;
    const next = value.slice(0, from) + character + value.slice(end);
    if (next.length > input.maxLength) return;

    const caret = from + character.length;
    if (next === value) {
      input.setSelectionRange(caret, caret);
      onSelectionChange?.();
    } else {
      pendingCaret.current = caret;
      onChange(next);
    }
  }

  function characterKey(character: string, label = character) {
    return (
      <button
        key={character}
        type="button"
        aria-label={label}
        className={character === " " ? "spelling-key-space" : undefined}
        onClick={(event) => {
          edit(character);
          if (/^[A-Z]$/.test(character)) setUppercase(false);
          // On iPhone Safari the tapped key can keep focus after the tap.
          // That focus was painted like a selected answer on the next frame.
          if (event.detail > 0) event.currentTarget.blur();
        }}
      >
        {label}
      </button>
    );
  }

  return (
    <fieldset
      className="spelling-keyboard"
      aria-label="拼写键盘"
      disabled={disabled}
      onPointerDown={(event) => event.preventDefault()}
    >
      {guided ? (
        <div className="spelling-key-row spelling-choices">
          {choices.length ? (
            choices.map((key) => characterKey(key, key === " " ? "空格" : key))
          ) : (
            <span role="status">已填满，可以检查或退格修改</span>
          )}
        </div>
      ) : (
        <>
          {(symbols ? symbolRows : letterRows).map((row, index) => (
            <div className="spelling-key-row" key={index}>
              {index === 2 && !symbols && (
                <button
                  type="button"
                  aria-label="切换大写"
                  aria-pressed={uppercase}
                  onClick={() => setUppercase(!uppercase)}
                >
                  <ArrowBigUp size={17} aria-hidden="true" />
                </button>
              )}
              {[...(uppercase && !symbols ? row.toUpperCase() : row)].map(
                (key) => characterKey(key),
              )}
              {index === 2 && (
                <button
                  type="button"
                  aria-label="退格"
                  onClick={() => edit("")}
                >
                  <Delete size={17} aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
          <div className="spelling-key-row spelling-key-actions">
            <button
              type="button"
              aria-label={symbols ? "切换字母" : "数字和符号"}
              onClick={() => {
                setUppercase(false);
                setSymbols(!symbols);
              }}
            >
              {symbols ? "ABC" : "123"}
            </button>
            {[..."'-/!?.,"].map((key) => characterKey(key))}
            {characterKey(" ", "空格")}
          </div>
        </>
      )}
      <div className="spelling-mode">
        <button type="button" onClick={toggleMode}>
          {guided ? "全键盘" : "五选一"}
        </button>
        {guided && (
          <button type="button" aria-label="退格" onClick={() => edit("")}>
            <Delete size={18} aria-hidden="true" /> 退格
          </button>
        )}
      </div>
    </fieldset>
  );
}
