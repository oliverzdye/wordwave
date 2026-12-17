import { expect, it } from "vitest";
import { parseLexicon } from "../../src/content/schema";
import {
  buildPartOfSpeechIndex,
  partOfSpeechFor,
} from "../../src/content/part-of-speech";
import type { Lexicon } from "../../src/content/types";

function lexicon(
  id: string,
  words: [english: string, pos?: string][],
): Lexicon {
  return parseLexicon({
    schemaVersion: 1,
    id,
    origin: "custom",
    contentVersion: "1",
    title: id,
    book: null,
    units: [{ id: "u1", title: "单元", order: 1 }],
    entries: words.map(([english, partOfSpeech], i) => ({
      id: `${id}:${i}`,
      bookId: null,
      unitId: "u1",
      order: i,
      english,
      chinese: "释义",
      ...(partOfSpeech ? { partOfSpeech } : {}),
      acceptedAnswers: [],
      casePolicy: "insensitive",
      kind: "word",
      source: { url: "test.json", page: null },
      audit: "draft",
    })),
  });
}

it("keeps the entry's own part of speech over the cross-lexicon index", () => {
  const source = lexicon("custom:source", [["apple", "n."]]);
  const target = lexicon("custom:target", [["apple", "名词"]]);
  const index = buildPartOfSpeechIndex([source, target]);
  expect(partOfSpeechFor(target.entries[0], index)).toBe("名词");
});

it("fills a missing part of speech from another lexicon", () => {
  const source = lexicon("custom:source", [["pilot", "名词"]]);
  const target = lexicon("custom:target", [["pilot"]]);
  const index = buildPartOfSpeechIndex([source, target]);
  expect(partOfSpeechFor(target.entries[0], index)).toBe("名词");
});

it("prefers a Chinese label over an abbreviation for the same word", () => {
  const abbreviated = lexicon("custom:abbr", [["apple", "n."]]);
  const chinese = lexicon("custom:zh", [["apple", "名词"]]);
  expect(buildPartOfSpeechIndex([abbreviated, chinese]).get("apple")).toBe(
    "名词",
  );
  expect(buildPartOfSpeechIndex([chinese, abbreviated]).get("apple")).toBe(
    "名词",
  );
});

it("matches across letter case and surrounding spaces", () => {
  const source = lexicon("custom:source", [["Apple", "名词"]]);
  const target = lexicon("custom:target", [["APPLE"]]);
  const index = buildPartOfSpeechIndex([source, target]);
  expect([...index.keys()]).toEqual(["apple"]);
  expect(partOfSpeechFor(target.entries[0], index)).toBe("名词");
  const padded = { ...target.entries[0], english: "  Apple  " };
  expect(partOfSpeechFor(padded, index)).toBe("名词");
});

it("returns undefined when no lexicon provides a part of speech", () => {
  const index = buildPartOfSpeechIndex([
    lexicon("custom:source", [["apple", "名词"], ["pilot"]]),
  ]);
  expect(index.has("pilot")).toBe(false);
  expect(
    partOfSpeechFor(lexicon("custom:target", [["pilot"]]).entries[0], index),
  ).toBeUndefined();
  expect(partOfSpeechFor(undefined, index)).toBeUndefined();
});
