import { it, expect } from "vitest";
import { parseLexicon } from "../../src/content/schema";
import { fixture } from "../fixtures/lexicon";
import { gradeAnswer, normalizeAnswer } from "../../src/learning/answer";
const entry = parseLexicon(fixture).entries[0];
it.each([
  ["  Apple  ", "correct"],
  ["ap ple", "incorrect"],
  ["appl", "incorrect"],
  [" ", "empty"],
])("普通词判定 %s", (answer, want) =>
  expect(gradeAnswer(entry, answer)).toBe(want),
);
it("区分强制大写且只接受明确的变体", () => {
  expect(
    gradeAnswer({ ...entry, english: "I", casePolicy: "exact" }, "i"),
  ).toBe("incorrect");
  expect(
    gradeAnswer({ ...entry, english: "I", casePolicy: "exact" }, " I "),
  ).toBe("correct");
  expect(
    gradeAnswer(
      { ...entry, english: "colour", acceptedAnswers: ["color"] },
      "color",
    ),
  ).toBe("correct");
  expect(
    gradeAnswer(
      { ...entry, english: "colour", acceptedAnswers: ["color"] },
      "colur",
    ),
  ).toBe("incorrect");
});
it("规范化撇号与空白而不删除连字符", () => {
  expect(normalizeAnswer("  let’s   go ")).toBe("let's go");
  expect(gradeAnswer({ ...entry, english: "ice-cream" }, "ice cream")).toBe(
    "incorrect",
  );
});
