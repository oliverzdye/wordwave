import type { Entry } from "../content/types";
export function normalizeAnswer(value: string): string {
  return value.trim().replace(/[‘’]/g, "'").replace(/\s+/g, " ");
}
export function gradeAnswer(
  entry: Entry,
  input: string,
): "empty" | "correct" | "incorrect" {
  const normalized = normalizeAnswer(input);
  if (!normalized) return "empty";
  const canonical = (s: string) =>
    entry.casePolicy === "exact"
      ? normalizeAnswer(s)
      : normalizeAnswer(s).toLowerCase();
  return [entry.english, ...entry.acceptedAnswers].some(
    (value) => canonical(value) === canonical(normalized),
  )
    ? "correct"
    : "incorrect";
}
