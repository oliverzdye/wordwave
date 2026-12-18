/** 游标按账号隔离：同一台设备上孩子和家长的进度不会互相覆盖。 */
export function cursorStorageKey(userId: string | null) {
  return userId ? `wordtide:feed-cursors:${userId}` : "wordtide:feed-cursors";
}

export function readCursors(key: string): Record<string, string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return saved && typeof saved === "object" && !Array.isArray(saved)
      ? Object.fromEntries(
          Object.entries(saved).filter(([, id]) => typeof id === "string"),
        )
      : {};
  } catch {
    return {};
  }
}

function unitsKey(userId: string | null) {
  return "wordtide:last-units:" + (userId ?? "guest");
}

export function lastUnits(userId: string | null) {
  return readCursors(unitsKey(userId));
}

export function rememberUnit(
  userId: string | null,
  book: string,
  unit: string,
) {
  try {
    const units = lastUnits(userId);
    if (units[book] !== unit)
      localStorage.setItem(
        unitsKey(userId),
        JSON.stringify({ ...units, [book]: unit }),
      );
  } catch {
    // Unit shortcuts are optional when local storage is disabled.
  }
}

export function clearBookProgress(userId: string | null) {
  localStorage.removeItem(unitsKey(userId));
  localStorage.removeItem(cursorStorageKey(userId));
}
