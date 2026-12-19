import type { Attempt, ReviewState } from "./types";
export const reviewIntervals = [1, 3, 7, 14, 30] as const;
// Parent imports describe prior study, without the time of each spelling.
// They inform review scheduling but cannot count as a new practice session.
export function isPracticeAnswer(attempt: Attempt) {
  return !attempt.id.startsWith("parent-import:");
}
export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function addDays(date: string, days: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function projectReview(
  attempts: Attempt[],
): Record<string, ReviewState> {
  const states: Record<string, ReviewState> = Object.create(null);
  const seen = new Set<string>();
  const lastSeen: Record<string, string> = Object.create(null);
  for (const a of [...attempts].sort(
    (a, b) =>
      (a.recordedOrder ?? Date.parse(a.answeredAt)) -
        (b.recordedOrder ?? Date.parse(b.answeredAt)) ||
      a.id.localeCompare(b.id),
  )) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    const s = states[a.entryId] ?? {
      entryId: a.entryId,
      stage: 0,
      dueDate: null,
      lastAdvancedDate: null,
      mistakes: 0,
      mastered: false,
    };
    const backwards =
      !!lastSeen[a.entryId] && a.localDate < lastSeen[a.entryId];
    if (a.outcome !== "independent") {
      s.stage = 0;
      s.mastered = false;
      s.mistakes += a.outcome === "incorrect" ? 1 : 0;
      const tomorrow = addDays(a.localDate, reviewIntervals[0]);
      s.dueDate =
        backwards && s.dueDate && s.dueDate > tomorrow ? s.dueDate : tomorrow;
    } else if (
      !backwards &&
      !s.mastered &&
      (!s.dueDate || a.localDate >= s.dueDate) &&
      (!s.lastAdvancedDate || a.localDate > s.lastAdvancedDate)
    ) {
      if (s.stage === 5) {
        s.mastered = true;
        s.dueDate = null;
      } else {
        s.dueDate = addDays(a.localDate, reviewIntervals[s.stage]);
        s.stage = (s.stage + 1) as ReviewState["stage"];
      }
      s.lastAdvancedDate = a.localDate;
    }
    lastSeen[a.entryId] = [lastSeen[a.entryId] ?? "", a.localDate]
      .sort()
      .at(-1)!;
    states[a.entryId] = s;
  }
  return states;
}
export function isDue(state: ReviewState, today: string) {
  return !state.mastered && state.dueDate !== null && state.dueDate <= today;
}
