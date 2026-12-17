import { it, expect } from "vitest";
import { parseLexicon } from "../../src/content/schema";
import { fixture } from "../fixtures/lexicon";
import { createSession, reduceSession } from "../../src/learning/session";
import type { Attempt, Session } from "../../src/learning/types";
const entries = parseLexicon(fixture).entries;
const session: Session = {
  id: "s",
  lexiconId: "custom:daily",
  contentVersion: "1",
  queue: [entries[0].id, entries[1].id],
  index: 0,
  answers: [],
  assisted: false,
  phase: "answering",
};
const attempt: Attempt = {
  id: "s:0",
  sessionId: "s",
  entryId: entries[0].id,
  lexiconId: session.lexiconId,
  contentVersion: "1",
  answeredAt: "2026-10-22T12:00:00Z",
  localDate: "2026-10-22",
  outcome: "incorrect",
  answer: "appel",
};
it("21 词在同一轮练习且无重复漏词", () => {
  const input = Array.from({ length: 21 }, (_, i) => ({
    ...entries[0],
    id: "word" + i,
  }));
  const rounds = createSession(
    input,
    { shuffle: true, kinds: ["word"] },
    () => 0.3,
  );
  expect(rounds.map((s) => s.queue.length)).toEqual([21]);
  expect(new Set(rounds.flatMap((s) => s.queue)).size).toBe(21);
});
it("空提交与错题重输不生成新记录", () => {
  expect(
    reduceSession(session, {
      type: "submit",
      attempt: { ...attempt, answer: " " },
    }).answers,
  ).toHaveLength(0);
  const first = reduceSession(session, { type: "submit", attempt });
  expect(first.phase).toBe("feedback");
  expect(
    reduceSession(first, {
      type: "submit",
      attempt: { ...attempt, outcome: "independent" },
    }).answers,
  ).toEqual([attempt]);
  expect(reduceSession(first, { type: "next" }).index).toBe(1);
});
it("提示后的首次作答记为辅助且换题重置", () => {
  const hinted = reduceSession(session, { type: "hint" });
  const feedback = reduceSession(hinted, {
    type: "submit",
    attempt: { ...attempt, outcome: "independent" },
  });
  expect(feedback.answers[0].outcome).toBe("assisted");
  expect(reduceSession(feedback, { type: "next" }).assisted).toBe(false);
});

it("超过十词的拼写轮次可完整备份恢复", async () => {
  const { sessionSchema } = await import("../../src/storage/backup");
  const input = Array.from({ length: 21 }, (_, i) => ({
    ...entries[0],
    id: `word${i}`,
  }));
  const [round] = createSession(input, { shuffle: false, kinds: ["word"] });
  const completed = {
    ...round,
    lexiconId: "custom:daily",
    contentVersion: "1",
    phase: "finished",
    index: 21,
    answers: input.map((e) => ({
      ...attempt,
      id: `${round.id}:${e.id}`,
      sessionId: round.id,
      entryId: e.id,
    })),
    reinforced: input.map((e) => e.id),
  };
  expect(sessionSchema.parse(completed).queue).toHaveLength(21);
});
