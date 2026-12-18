import { expect, it } from "vitest";
import { letterChoices } from "../../src/features/practice/SpellingKeyboard";

it("每一步的五个候选不重复，包含原大小写、标点、数字或空格", () => {
  for (const target of "Let's go, Polly! 123.") {
    const keys = letterChoices(target);
    expect(keys).toHaveLength(5);
    expect(new Set(keys).size).toBe(5);
    expect(keys).toContain(target);
  }
});
