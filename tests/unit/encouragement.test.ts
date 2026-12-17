import { it, expect } from "vitest";
import { feedbackCopy, canRevealAnswer } from "../../src/learning/encouragement";
import type { Attempt } from "../../src/learning/types";

const base: Attempt = {
  id: "s:0",
  sessionId: "s",
  entryId: "custom:daily:apple",
  lexiconId: "custom:daily",
  contentVersion: "1",
  answeredAt: "2026-10-26T12:00:00.000Z",
  localDate: "2026-10-26",
  outcome: "independent",
  correctness: "correct",
  help: "none",
  targetMatched: true,
  answer: "apple",
};

it("按独立拼对的连击阶段给出递进激励文案", () => {
  expect(feedbackCopy(base, 1).title).toBe("拼对了！");
  expect(feedbackCopy(base, 2).title).toMatch(/^2 连击！/);
  expect(feedbackCopy(base, 3).title).toMatch(/^3 连击！/);
  expect(feedbackCopy(base, 6).title).toMatch(/^6 连击！/);
  expect(feedbackCopy(base, 10).title).toMatch(/^10 连击！/);
  expect(feedbackCopy(base, 10).tone).toBe("combo-max");
  expect(feedbackCopy(base, 10).reward).toBe(50);
});

it("同一会话里连续连击的激励短语不重复", () => {
  const phrase = (combo: number) =>
    feedbackCopy(base, combo).title.split("连击！")[1] ?? "";
  expect(phrase(2)).not.toBe(phrase(3));
  expect(phrase(3)).not.toBe(phrase(4));
  expect(phrase(4)).not.toBe(phrase(5));
  expect(phrase(6)).not.toBe(phrase(7));
  expect(phrase(9)).not.toBe(phrase(10));
  expect(phrase(10)).not.toBe(phrase(11));
});

it("同样的连击文案保持稳定，不同会话轮换措辞", () => {
  expect(feedbackCopy(base, 4).title).toBe(feedbackCopy(base, 4).title);
  const other: Attempt = { ...base, sessionId: "another-session" };
  expect(feedbackCopy(other, 4).title).toBe(feedbackCopy(other, 4).title);
});

it("不同帮助结果使用不同鼓励语气", () => {
  expect(
    feedbackCopy({ ...base, outcome: "assisted", help: "initial" }, 0).title,
  ).toBe("用提示拼对了！");
  expect(
    feedbackCopy({ ...base, correctness: "unanswered", outcome: "assisted", help: "answer" }, 0).title,
  ).toBe("先把答案记住！");
  expect(feedbackCopy({ ...base, correctness: "incorrect", outcome: "incorrect" }, 0).title).toBe(
    "差一点点！",
  );
});

it("答对后不再提供查看答案，错误或仅看答案后仍可查看", () => {
  expect(canRevealAnswer(base)).toBe(false);
  expect(canRevealAnswer({ ...base, outcome: "assisted" })).toBe(false);
  expect(
    canRevealAnswer({ ...base, correctness: "incorrect", outcome: "incorrect" }),
  ).toBe(true);
  expect(
    canRevealAnswer({ ...base, correctness: "unanswered", outcome: "assisted" }),
  ).toBe(true);
});
