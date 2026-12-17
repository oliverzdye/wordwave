import { expect, it } from "vitest";
import {
  getPronunciation,
  pronunciations,
} from "../../src/content/pronunciation";

it("explicit syllables preserve spelling and stress, without guessing unknown words", () => {
  expect(getPronunciation("magical")?.syllables).toEqual(["mag", "i", "cal"]);
  expect(getPronunciation("magical")?.stress).toBe(0);
  expect(getPronunciation("eraser")?.stress).toBe(1);
  expect(getPronunciation("friend")?.syllables).toEqual(["friend"]);
  expect(getPronunciation("inventedwordxyz")).toBeUndefined();
  expect(getPronunciation("stand up")).toBeUndefined();
  for (const [word, data] of Object.entries(pronunciations)) {
    expect(data.syllables.join(""), word).toBe(word);
    expect(data.stress).toBeGreaterThanOrEqual(0);
    expect(data.stress).toBeLessThan(data.syllables.length);
  }
});
