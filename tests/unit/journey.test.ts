import { it, expect, vi } from "vitest";
import { emptySnapshot } from "../../src/storage/types";
import { parseLexicon } from "../../src/content/schema";
import { fixture } from "../fixtures/lexicon";
import {
  createPlan,
  resumeTarget,
  resumeTargetForBook,
  dailySelection,
  extraPracticeGroups,
} from "../../src/learning/plans";
import { evaluateAnswer } from "../../src/content/teaching";
import { reduceSession } from "../../src/learning/session";
import { attempt, feedback } from "../fixtures/progress";
import { readFileSync } from "node:fs";
const lexicon = parseLexicon(fixture);
const book4 = {
  id: "book-4",
  seriesId: "series",
  grade: 4 as const,
  volume: "upper" as const,
  title: "四年级上册",
  edition: "测试版",
  isbn: null,
  readiness: "verified" as const,
  contentVersion: "1",
  lexiconUrl: "/lexicons/book-4.json",
  sourceUrls: ["https://example.com/4"],
  sourceDocument: { name: "test.docx", sha256: "a".repeat(64) },
};
const lexicon4 = parseLexicon({
  ...fixture,
  id: "provided:book-4",
  origin: "provided",
  contentVersion: "1",
  book: book4,
  entries: fixture.entries.map((entry, i) => ({
    ...entry,
    id: "provided:book-4:w" + i,
    bookId: "book-4",
    audit: "verified",
    source: { url: "document:sha256:" + "a".repeat(64), page: "1" },
  })),
});
it("提示后错误仍记错误，帮助类型独立保留", () => {
  const s = {
    ...feedback,
    index: 0,
    answers: [],
    phase: "answering" as const,
    assisted: true,
  };
  const result = reduceSession(s, {
    type: "submit",
    attempt: { ...attempt, correctness: "incorrect", help: "initial" },
  });
  expect(result.answers[0].outcome).toBe("incorrect");
});
it("旧多轮计划完成首轮后仍能续练，补练后恢复父计划", () => {
  const data = emptySnapshot();
  const words = Array.from({ length: 11 }, (_, i) => ({
    ...lexicon.entries[0],
    id: "w" + i,
  }));
  const created = createPlan(
    [
      { lexicon, entries: words.slice(0, 10) },
      { lexicon, entries: words.slice(10) },
    ],
    data.preferences,
    {
      kind: "course",
      title: "单元",
    },
  );
  data.plans.push(created.plan);
  data.sessions.push(...created.sessions);
  data.sessions[0] = { ...data.sessions[0], phase: "finished", index: 10 };
  data.preferences.activePlanId = created.plan.id;
  expect(resumeTarget(data)?.session.id).toBe(created.sessions[1].id);
  const child = createPlan(
    [{ lexicon, entries: [words[0]] }],
    data.preferences,
    { kind: "remedial", title: "巩固", parentPlanId: created.plan.id },
  );
  data.plans.push(child.plan);
  data.sessions.push({ ...child.sessions[0], phase: "finished", index: 1 });
  data.preferences.activePlanId = child.plan.id;
  expect(resumeTarget(data)?.plan?.id).toBe(created.plan.id);
  expect(created.plan.roundIds).toHaveLength(2);
});
it("复习与补练不受新词词类过滤影响", () => {
  const p = createPlan(
    [{ lexicon, entries: [{ ...lexicon.entries[0], kind: "phrase" }] }],
    emptySnapshot().preferences,
    { kind: "review", title: "复习" },
  );
  expect(p.sessions[0].queue).toHaveLength(1);
});
it("同义表达接受但与目标词匹配分开记录，不扩大到任意同中文词", () => {
  const book = JSON.parse(
    readFileSync("public/lexicons/fltrp-provided-2024-3a.json", "utf8"),
  );
  const entry = book.entries.find(
    (e: { english: string }) => e.english === "everyone",
  );
  expect(evaluateAnswer(entry, "everybody")).toEqual({
    grade: "correct",
    targetMatched: false,
  });
  expect(evaluateAnswer(entry, "everyone")).toEqual({
    grade: "correct",
    targetMatched: true,
  });
  expect(
    evaluateAnswer({ ...entry, id: "custom:test:word" }, "everybody").grade,
  ).toBe("incorrect");
});
it("日任务优先到期词，包含所有待练词", () => {
  const data = emptySnapshot();
  data.preferences.selectedBookId = lexicon.id;
  data.preferences.selectedUnitId = "u1";
  data.preferences.dailyGoal = 5;
  const a = {
    ...attempt,
    answeredAt: "2026-10-21T12:00:00.000Z",
    localDate: "2026-10-21",
  };
  data.attempts.push(a);
  data.sessions.push({ ...feedback, answers: [a] });
  const selection = dailySelection(data, [lexicon], "2026-10-23");
  expect(selection.dueCount).toBe(1);
  expect(selection.newCount).toBe(2);
  expect(selection.groups[0].entries[0].id).toBe(attempt.entryId);
});
it("切换到新教材后，每日练习不再混入旧教材的到期词", () => {
  const data = emptySnapshot();
  data.preferences.selectedBookId = lexicon4.id;
  data.preferences.selectedUnitId = "u1";
  data.preferences.dailyGoal = 5;
  data.attempts = [
    {
      ...attempt,
      id: "a:old",
      entryId: lexicon.entries[0].id,
      lexiconId: lexicon.id,
      localDate: "2026-10-20",
      answeredAt: "2026-10-20T12:00:00.000Z",
    },
  ];
  const task = dailySelection(data, [lexicon, lexicon4], "2026-10-23");
  expect(task.groups.every((g) => g.lexicon.id === lexicon4.id)).toBe(true);
  expect(task.groups[0].entries[0].id).toBe(lexicon4.entries[0].id);
  expect(task.dueCount).toBe(0);
});

it("切换到新教材后，旧教材的未完成练习不再被续上", () => {
  const data = emptySnapshot();
  const created = createPlan(
    [{ lexicon, entries: lexicon.entries }],
    data.preferences,
    {
      kind: "course",
      title: "三年级旧练习",
    },
  );
  data.plans = [created.plan];
  data.sessions = [...created.sessions];
  data.preferences.activePlanId = created.plan.id;
  data.preferences.selectedBookId = lexicon4.id;
  expect(
    resumeTargetForBook(data, [lexicon, lexicon4], lexicon4.id),
  ).toBeUndefined();
  data.preferences.selectedBookId = lexicon.id;
  expect(
    resumeTargetForBook(data, [lexicon, lexicon4], lexicon.id)?.session.id,
  ).toBe(created.sessions[0].id);
});

it("归档或移除词表不再成为首页强制续练目标", () => {
  const data = emptySnapshot();
  const p = createPlan(
    [{ lexicon, entries: lexicon.entries }],
    data.preferences,
    { kind: "course", title: "旧作业" },
  );
  data.plans = [p.plan];
  data.sessions = p.sessions;
  data.preferences.activePlanId = p.plan.id;
  data.preferences.activeSessionId = p.sessions[0].id;
  data.preferences.archivedLexiconIds = [lexicon.id];
  expect(resumeTarget(data)).toBeUndefined();
});
it("跨天会先复习到期词，今日重复作答只统计一个词", () => {
  const data = emptySnapshot();
  data.preferences.selectedBookId = lexicon.id;
  data.preferences.selectedUnitId = "u1";
  data.preferences.dailyGoal = 5;
  data.attempts = [
    { ...attempt, localDate: "2026-10-23" },
    { ...attempt, id: "repeat", localDate: "2026-10-23" },
  ];
  const today = dailySelection(data, [lexicon], "2026-10-23");
  expect(today.doneCount).toBe(1);
  expect(today.dueCount).toBe(0);
  const tomorrow = dailySelection(data, [lexicon], "2026-10-24");
  expect(tomorrow.doneCount).toBe(0);
  expect(tomorrow.dueCount).toBe(1);
  expect(tomorrow.groups[0].entries[0].id).toBe(attempt.entryId);
});
it("每日任务受单日上限约束：新词补足到目标，今天已完成的不再重复排入", () => {
  const data = emptySnapshot();
  data.preferences.selectedBookId = lexicon.id;
  data.preferences.selectedUnitId = "u1";
  data.preferences.dailyGoal = 5;
  const many = {
    ...lexicon,
    entries: Array.from({ length: 20 }, (_, i) => ({
      ...lexicon.entries[0],
      id: "w" + i,
    })),
  };
  const task = dailySelection(data, [many]);
  expect(task.goal).toBe(5);
  expect(task.newCount).toBe(5);
  expect(task.newTotal).toBe(20);
  expect(task.goalMet).toBe(false);
  data.attempts = Array.from({ length: 5 }, (_, i) => ({
    ...attempt,
    id: `today-${i}`,
    entryId: `other-${i}`,
    localDate: "2026-10-23",
  }));
  const done = dailySelection(data, [many], "2026-10-23");
  expect(done.newCount).toBe(0);
  expect(done.goalMet).toBe(true);
});
it("逾期词多于每日目标时分批：到期优先，新词让位", () => {
  const data = emptySnapshot();
  data.preferences.selectedBookId = lexicon.id;
  data.preferences.selectedUnitId = "u1";
  data.preferences.dailyGoal = 2;
  const many = {
    ...lexicon,
    entries: Array.from({ length: 6 }, (_, i) => ({
      ...lexicon.entries[0],
      id: "w" + i,
    })),
  };
  data.attempts = many.entries.map((entry, i) => ({
    ...attempt,
    id: "overdue-" + i,
    entryId: entry.id,
    lexiconId: many.id,
    localDate: "2026-10-20",
    answeredAt: `2026-10-20T12:00:0${i}.000Z`,
  }));
  const task = dailySelection(data, [many], "2026-10-23");
  expect(task.dueTotal).toBe(6);
  expect(task.dueCount).toBe(2);
  expect(task.newCount).toBe(0);
  expect(task.groups[0].entries).toHaveLength(2);
});
it("已知到期词尚未加载时，不按不完整词表生成每日新词计划", () => {
  const data = emptySnapshot();
  data.preferences.selectedBookId = lexicon.id;
  data.preferences.selectedUnitId = "u1";
  data.attempts = [
    {
      ...attempt,
      lexiconId: "missing",
      entryId: "missing:word",
      localDate: "2026-10-22",
    },
  ];
  const task = dailySelection(data, [lexicon], "2026-10-23");
  expect(task).toHaveProperty("unavailableReviewCount", 1);
  expect(task.groups).toEqual([]);
});
it("每日打乱新词顺序时仍保留复习优先", () => {
  const data = emptySnapshot();
  data.preferences.selectedBookId = lexicon.id;
  data.preferences.selectedUnitId = "u1";
  data.preferences.shuffle = true;
  data.attempts = [{ ...attempt, localDate: "2026-10-22" }];
  const random = vi.spyOn(Math, "random").mockReturnValue(0);
  try {
    const task = dailySelection(data, [lexicon], "2026-10-23");
    expect(task.groups.flatMap((g) => g.entries.map((e) => e.id))).toEqual([
      lexicon.entries[0].id,
      lexicon.entries[2].id,
      lexicon.entries[1].id,
    ]);
  } finally {
    random.mockRestore();
  }
});

it("继续练习先取当前单元未练词，不从已练词重新开始", () => {
  const data = emptySnapshot();
  data.preferences.selectedBookId = lexicon.id;
  data.preferences.selectedUnitId = "u1";
  data.attempts = [attempt];
  const groups = extraPracticeGroups(data, [lexicon]);
  expect(groups).toHaveLength(1);
  expect(groups[0].entries.map((entry) => entry.id)).toEqual([
    "custom:daily:friend",
    "custom:daily:happy",
  ]);
});

it("当前单元全部练过后仍允许重复练习", () => {
  const data = emptySnapshot();
  data.preferences.selectedBookId = lexicon.id;
  data.preferences.selectedUnitId = "u1";
  data.attempts = lexicon.entries.map((entry, i) => ({
    ...attempt,
    id: "attempt-" + i,
    entryId: entry.id,
  }));
  expect(
    extraPracticeGroups(data, [lexicon])[0].entries.map((entry) => entry.id),
  ).toEqual([
    "custom:daily:apple",
    "custom:daily:friend",
    "custom:daily:happy",
  ]);
});

it("没有选中教材或单元时不能创建额外练习", () => {
  expect(extraPracticeGroups(emptySnapshot(), [lexicon])).toEqual([]);
});
it("本地教材历史版本必须匹配当前目录，旧版不能冒充当前教材", async () => {
  const { resolveLearningLexicons } = await import("../../src/learning/plans");
  const { providedBook, providedLexicon } =
    await import("../fixtures/provided");
  const course = parseLexicon(providedLexicon),
    data = emptySnapshot();
  data.lexiconHistory = [course];
  expect(resolveLearningLexicons(data, [], [providedBook])).toEqual([course]);
  expect(
    resolveLearningLexicons(
      data,
      [],
      [{ ...providedBook, contentVersion: "new-edition" }],
    ),
  ).toEqual([]);
});

it("跨词库、跨单元切回，能找到各自未完成的练习", () => {
  const data = emptySnapshot();
  const split = {
    ...lexicon,
    units: [...lexicon.units, { id: "u2", title: "第二单元", order: 2 }],
    entries: lexicon.entries.map((entry, index) =>
      index ? { ...entry, unitId: "u2" } : entry,
    ),
  };
  for (const [book, unit] of [[split, "u1"], [split, "u2"], [lexicon4, "u1"]] as const) {
    const created = createPlan(
      [{ lexicon: book, entries: book.entries.filter((entry) => entry.unitId === unit) }],
      data.preferences,
      { kind: "course", title: unit },
    );
    data.plans.push(created.plan);
    data.sessions.push(...created.sessions);
    data.preferences.activePlanId = created.plan.id;
  }
  for (const [index, unitId] of ["u1", "u2"].entries()) {
    data.preferences.selectedUnitId = unitId;
    expect(resumeTargetForBook(data, [split, lexicon4], split.id)?.session.id)
      .toBe(data.sessions[index].id);
  }
});
