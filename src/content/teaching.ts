import type { Entry } from "./types";
import { gradeAnswer } from "../learning/answer";
// Reviewed teaching equivalents; the supplied source vocabulary stays unchanged.
const equivalents: Record<string, string[]> = {
  everyone: ["everybody"],
  everybody: ["everyone"],
  dad: ["daddy"],
  daddy: ["dad", "father"],
  mum: ["mummy"],
  mummy: ["mum", "mother"],
  small: ["little"],
  little: ["small"],
  "half past seven": ["seven thirty"],
  "seven thirty": ["half past seven"],
};
export function evaluateAnswer(
  entry: Entry,
  raw: string,
): { grade: "correct" | "incorrect" | "empty"; targetMatched: boolean } {
  const grade = gradeAnswer(entry, raw);
  if (grade !== "incorrect")
    return { grade, targetMatched: grade === "correct" };
  const permitted =
    (entry.bookId === "fltrp-provided-2024-3a" &&
      ["everyone", "everybody", "dad", "daddy", "mum", "mummy"].includes(
        entry.english,
      )) ||
    (entry.bookId === "fltrp-provided-2024-3b" &&
      ["small", "little", "half past seven", "seven thirty"].includes(
        entry.english,
      ));
  if (
    entry.id.startsWith("provided:") &&
    permitted &&
    gradeAnswer(
      { ...entry, acceptedAnswers: equivalents[entry.english] ?? [] },
      raw,
    ) === "correct"
  )
    return { grade: "correct", targetMatched: false };
  return { grade, targetMatched: false };
}
