import { useMemo, useSyncExternalStore } from "react";

function knownWordsKey(userId: string | null) {
  return "wordtide:known-words:" + (userId ?? "guest");
}

// Browser storage events reach other tabs only. Notify the library panel in
// this tab as well, and let React re-read the current student's own snapshot.
const changed = "wordtide:known-words-changed";
function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(changed, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(changed, notify);
  };
}

export function clearKnownWords(userId: string | null) {
  localStorage.removeItem(knownWordsKey(userId));
  window.dispatchEvent(new Event(changed));
}

function readWords(value: string | null): Set<string> {
  const data: unknown = JSON.parse(value ?? "[]");
  return new Set(Array.isArray(data) ? data.filter((id): id is string => typeof id === "string") : []);
}

export function useKnownWords(userId: string | null) {
  const key = knownWordsKey(userId);
  const value = useSyncExternalStore(subscribe, () => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  });
  const ids = useMemo(() => {
    try {
      return readWords(value);
    } catch {
      return new Set<string>();
    }
  }, [value]);

  function setKnown(id: string, known: boolean) {
    try {
      const next = readWords(localStorage.getItem(key));
      if (known) next.add(id);
      else next.delete(id);
      localStorage.setItem(key, JSON.stringify([...next]));
      window.dispatchEvent(new Event(changed));
      return true;
    } catch {
      return false;
    }
  }

  return { ids, setKnown };
}
