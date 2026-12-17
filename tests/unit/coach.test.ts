import { expect, it } from "vitest";
import { fixture } from "../fixtures/lexicon";
import { parseLexicon } from "../../src/content/schema";
import {
  coachEligible,
  createCoachSession,
  reduceCoachSession,
  coachReview,
} from "../../src/learning/coach";

const lexicon = parseLexicon(fixture);
function learned() {
  let s = createCoachSession(lexicon, lexicon.entries.slice(0, 1));
  s = reduceCoachSession(s, { type: "played" }, lexicon);
  s = reduceCoachSession(s, { type: "next" }, lexicon);
  expect(s.phase).toBe("cloze");
  s = reduceCoachSession(s, { type: "answer", value: "ple" }, lexicon);
  expect(s.phase).toBe("recall");
  s = reduceCoachSession(s, { type: "answer", value: "apple" }, lexicon);
  return s;
}
it("requires listening, cloze and whole-word recall before a separate dictation", () => {
  const s = createCoachSession(lexicon, lexicon.entries.slice(0, 1));
  expect(() => reduceCoachSession(s, { type: "next" }, lexicon)).toThrow();
  const test = learned();
  expect(test.phase).toBe("dictation");
  expect(test.answers).toEqual([]);
  expect(test.heard).toBe(false);
  expect(() =>
    reduceCoachSession(test, { type: "answer", value: "apple" }, lexicon),
  ).toThrow();
});
it("persists help and never replaces first dictation with a retry", () => {
  let s = learned();
  s = reduceCoachSession(s, { type: "played" }, lexicon);
  s = reduceCoachSession(s, { type: "hint", kind: "meaning" }, lexicon);
  s = reduceCoachSession(
    s,
    { type: "answer", value: "appel", date: "2026-11-05" },
    lexicon,
  );
  expect(s.answers[0]).toMatchObject({
    outcome: "incorrect",
    help: "meaning",
  });
  const first = structuredClone(s.answers[0]);
  s = reduceCoachSession(s, { type: "hide" }, lexicon);
  s = reduceCoachSession(s, { type: "retry", value: "apple" }, lexicon);
  expect(s.reinforced).toContain(lexicon.entries[0].id);
  expect(s.answers[0]).toEqual(first);
  s = reduceCoachSession(s, { type: "next" }, lexicon);
  expect(s.phase).toBe("finished");
});
it("helped correct answers are assisted, normal replay is independent", () => {
  for (const help of [false, true]) {
    let s = learned();
    s = reduceCoachSession(s, { type: "played" }, lexicon);
    if (help)
      s = reduceCoachSession(s, { type: "hint", kind: "syllables" }, lexicon);
    s = reduceCoachSession(
      s,
      { type: "answer", value: "apple", date: "2026-11-05" },
      lexicon,
    );
    expect(s.answers[0].outcome).toBe(help ? "assisted" : "independent");
  }
});
it("lets words without curated syllables skip cloze and continue to dictation", () => {
  const entry = {
    ...lexicon.entries[0],
    id: "custom:daily:invented",
    english: "inventedwordxyz",
  };
  const custom = { ...lexicon, entries: [entry] };
  expect(coachEligible(custom.entries)).toEqual(custom.entries);
  let s = createCoachSession(custom, custom.entries);
  s = reduceCoachSession(s, { type: "played" }, custom);
  s = reduceCoachSession(s, { type: "next" }, custom);
  expect(s.phase).toBe("recall");
  s = reduceCoachSession(
    s,
    { type: "answer", value: "inventedwordxyz" },
    custom,
  );
  expect(s.phase).toBe("dictation");
});
it("review is book-scoped and same-day success cannot advance twice", () => {
  let s = learned();
  s = reduceCoachSession(s, { type: "played" }, lexicon);
  s = reduceCoachSession(
    s,
    { type: "answer", value: "apple", date: "2026-11-05" },
    lexicon,
  );
  const again = { ...s, id: "another-session" };
  expect(
    coachReview([s, again], lexicon.id)[lexicon.entries[0].id],
  ).toMatchObject({ stage: 1, dueDate: "2026-11-06" });
  expect(coachReview([s], "other-book")).toEqual({});
});
it("early practice does not shorten a scheduled review interval", () => {
  let s = learned();
  s = reduceCoachSession(s, { type: "played" }, lexicon);
  s = reduceCoachSession(
    s,
    { type: "answer", value: "apple", date: "2026-11-05" },
    lexicon,
  );
  // Keep the timestamp consistent with the historical practice date used below.
  s = {
    ...s,
    answers: s.answers.map((a) => ({
      ...a,
      answeredAt: "2026-11-05T01:00:00.000Z",
    })),
  };
  const second = {
    ...s,
    id: "second",
    answers: s.answers.map((a) => ({
      ...a,
      localDate: "2026-11-06",
      answeredAt: "2026-11-06T01:00:00.000Z",
    })),
  };
  const early = {
    ...s,
    id: "early",
    answers: s.answers.map((a) => ({
      ...a,
      localDate: "2026-11-07",
      answeredAt: "2026-11-07T01:00:00.000Z",
    })),
  };
  expect(
    coachReview([s, second, early], lexicon.id)[lexicon.entries[0].id],
  ).toMatchObject({ stage: 2, dueDate: "2026-11-09" });
});
