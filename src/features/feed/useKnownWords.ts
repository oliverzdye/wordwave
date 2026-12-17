import { useEffect, useState } from "react";

function knownWordsKey(userId: string | null) {
  return "wordtide:known-words:" + (userId ?? "guest");
}

export function clearKnownWords(userId: string | null) {
  localStorage.removeItem(knownWordsKey(userId));
}

function readWords(key: string): Set<string> {
  const data: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
  return new Set(Array.isArray(data) ? data.filter((id): id is string => typeof id === "string") : []);
}

function restoreWords(key: string) {
  try {
    return readWords(key);
  } catch {
    return new Set<string>();
  }
}

export function useKnownWords(userId: string | null) {
  const key = knownWordsKey(userId);
  const [ids, setIds] = useState(() => restoreWords(key));
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === key || event.key === null)) {
        setIds(restoreWords(key));
      }
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);

  function setKnown(id: string, known: boolean) {
    try {
      const next = readWords(key);
      if (known) next.add(id);
      else next.delete(id);
      localStorage.setItem(key, JSON.stringify([...next]));
      setIds(next);
      return true;
    } catch {
      return false;
    }
  }

  return { ids, setKnown };
}
