import { afterEach, expect, it } from "vitest";
import {
  learnerKey,
  learnerSnapshot,
  rememberStudent,
  restoredStudent,
  seedLearner,
} from "../../src/storage/learner";
import {
  accountDatabaseName,
  guestDatabaseName,
  openRepository,
} from "../../src/storage/repository";
import { emptySnapshot } from "../../src/storage/types";
import { validateSnapshot } from "../../src/storage/backup";
import {
  writeSelectionDraft,
  readSelectionDraft,
  clearSelectionDraft,
} from "../../src/storage/selection-draft";
import { feedback, attempt } from "../fixtures/progress";

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

it("同一份历史计划中的学生课程、在学单词及未标注记录分别恢复，原记录不变", () => {
  const data = emptySnapshot();
  const books = [
    "custom:lms-9-11-A",
    "custom:parent-wordcamp-22",
    "provided:polly-level-1",
    "custom:lms-8-11-B",
  ];
  for (const lexiconId of books) {
    const entryId = lexiconId + ":a:1";
    const answer = {
      ...attempt,
      lexiconId,
      entryId,
      sessionId: lexiconId,
      id: entryId,
    };
    data.attempts.push(answer);
    data.sessions.push({
      ...feedback,
      lexiconId,
      id: lexiconId,
      answers: [answer],
      queue: [entryId],
    });
    data.favorites.push(entryId);
  }
  data.plans.push({
    id: "mixed",
    createdDate: "2026-10-22",
    title: "复习",
    kind: "review",
    roundIds: books,
  });
  data.preferences.activeSessionId = books[1];
  data.preferences.activePlanId = "mixed";
  data.preferences.selectedBookId = books[1];
  const saved = structuredClone(data);
  const a = validateSnapshot(learnerSnapshot(data, 9, 11, true));
  const b = validateSnapshot(learnerSnapshot(data, 9, 22, false));
  expect(a.favorites).toEqual([data.favorites[0], data.favorites[2]]);
  expect(a.preferences.activeSessionId).toBeNull();
  expect(a.preferences.selectedBookId).toBeNull();
  expect(b.plans[0].roundIds).toEqual([books[1]]);
  expect(b.attempts.map((a) => a.entryId)).toEqual([data.favorites[1]]);
  expect(data).toEqual(saved);
});

it("同一账号的旧收藏只交给首次选中的学员，切回时不复活已取消收藏", async () => {
  const parent = 357;
  const old = await openRepository(accountDatabaseName("parent-" + parent));
  const a = await openRepository(accountDatabaseName(learnerKey(parent, 11)));
  const b = await openRepository(accountDatabaseName(learnerKey(parent, 22)));
  try {
    await old.saveFavorites(["old", "custom:parent-wordcamp-22:all:1"]);
    await seedLearner(a, parent, 11);
    await seedLearner(b, parent, 22);
    expect((await a.read()).favorites).toEqual(["old"]);
    expect((await b.read()).favorites).toEqual([
      "custom:parent-wordcamp-22:all:1",
    ]);
    await a.setFavorite("old", false);
    await seedLearner(a, parent, 11);
    expect((await a.read()).favorites).toEqual([]);
    expect((await old.read()).favorites).toHaveLength(2);
  } finally {
    await Promise.all([old.close(), a.close(), b.close()]);
  }
});

it("学员选择按家长存储，待保存的单元与每日目标按学员恢复", () => {
  rememberStudent(1, 22);
  const students = [{ id: 11 }, { id: 22 }];
  expect(restoredStudent(1, students)).toBe(22);
  expect(restoredStudent(2, students)).toBe(11);
  expect(restoredStudent(1, [{ id: 11 }])).toBe(11);
  writeSelectionDraft({ dailyGoal: 15 }, learnerKey(1, 11));
  writeSelectionDraft({ selectedUnitId: "u2" }, learnerKey(1, 22));
  expect(readSelectionDraft()).toBeUndefined();
  expect(readSelectionDraft(learnerKey(1, 22))?.patch).toEqual({
    selectedUnitId: "u2",
  });
  clearSelectionDraft(undefined, learnerKey(1, 22));
  expect(readSelectionDraft(learnerKey(1, 11))?.patch).toEqual({
    dailyGoal: 15,
  });
});

it("两个页面交替操作同一词库时只更改目标收藏", async () => {
  const name = crypto.randomUUID();
  const a = await openRepository(name),
    b = await openRepository(name);
  try {
    await Promise.all([a.setFavorite("a", true), b.setFavorite("b", true)]);
    await a.setFavorite("a", false);
    expect((await a.read()).favorites).toEqual(["b"]);
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});

it("仅有每日目标也保留原设置，不同家长不能重复认领同一批游客记录", async () => {
  const guest = await openRepository(guestDatabaseName());
  const old = await openRepository(accountDatabaseName("parent-935"));
  const [a, b, c] = await Promise.all(
    [935, 936, 937].map((id) =>
      openRepository(accountDatabaseName(learnerKey(id, 1))),
    ),
  );
  try {
    await guest.saveFavorites(["guest-bookmark"]);
    await old.patchPreferences({ dailyGoal: 25 });
    await seedLearner(a, 935, 1);
    expect((await a.read()).preferences.dailyGoal).toBe(25);
    expect((await a.read()).favorites).toEqual([]);
    await Promise.all([seedLearner(b, 936, 1), seedLearner(c, 937, 1)]);
    const kids = await Promise.all([b.read(), c.read()]);
    expect(kids.flatMap((s) => s.favorites)).toEqual(["guest-bookmark"]);
    expect((await guest.read()).favorites).toEqual(["guest-bookmark"]);
  } finally {
    await Promise.all([guest, old, a, b, c].map((r) => r.close()));
  }
});

it("只有有效学习日的同步不能覆盖已选教材、词类或目标", async () => {
  const repo = await openRepository(crypto.randomUUID());
  try {
    await repo.patchPreferences({
      dailyGoal: 35,
      selectedBookId: "book",
      includeKinds: ["word", "phrase"],
    });
    const incoming = emptySnapshot();
    incoming.rewards.goalMetDates = ["2025-10-01"];
    await repo.mergeSnapshot(incoming);
    const saved = await repo.read();
    expect(saved.preferences).toMatchObject({
      dailyGoal: 35,
      selectedBookId: "book",
      includeKinds: ["word", "phrase"],
    });
    expect(saved.rewards.goalMetDates).toEqual(["2025-10-01"]);
  } finally {
    await repo.close();
  }
});
