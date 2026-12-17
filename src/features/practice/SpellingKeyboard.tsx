import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ArrowBigUp, Delete } from "lucide-react";

const letterRows = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const symbolRows = ["1234567890", "@#$%&*+=_", '():;"[]'];

export function SpellingKeyboard({
  inputRef,
  value,
  onChange,
  onSelectionChange,
  disabled,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSelectionChange?: () => void;
  disabled: boolean;
}) {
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
        onClick={() => {
          edit(character);
          if (/^[A-Z]$/.test(character)) setUppercase(false);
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
          {[...(uppercase && !symbols ? row.toUpperCase() : row)].map((key) =>
            characterKey(key),
          )}
          {index === 2 && (
            <button type="button" aria-label="退格" onClick={() => edit("")}>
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
    </fieldset>
  );
}
