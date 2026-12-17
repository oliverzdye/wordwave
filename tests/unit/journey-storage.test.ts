import { it, expect, vi } from "vitest";
import { openRepository } from "../../src/storage/repository";
import { emptySnapshot } from "../../src/storage/types";
import {
  validateSnapshot,
  parseBackup,
  serializeBackup,
} from "../../src/storage/backup";
import { parseLexicon } from "../../src/content/schema";
import { fixture } from "../fixtures/lexicon";
import { attempt, feedback } from "../fixtures/progress";

it("旧快照迁移保留首次辅助记录，不推测正确性", () => {
  const old = {
    attempts: [],
    sessions: [],
    customLexicons: [],
    preferences: {
      selectedBookId: null,
      includeKinds: ["word"],
      shuffle: false,
      activeSessionId: null,
      pendingRoundIds: [],
    },
  };
  const data = validateSnapshot(old);
  expect(data.plans).toEqual([]);
  expect(data.preferences.dailyGoal).toBe(10);
  expect(data.preferences.selectedUnitId).toBeNull();
});
it("计划、课程版本和输入草稿可以原子保存并备份恢复", async () => {
  const repo = await openRepository(crypto.randomUUID());
  const lexicon = parseLexicon(fixture);
  const session = {
    ...feedback,
    id: "new-session",
    index: 0,
    answers: [],
    phase: "answering" as const,
    draft: { entryId: feedback.queue[0], answer: "app", retry: "" },
  };
  const plan = {
    id: "plan",
    title: "今天",
    kind: "daily" as const,
    createdDate: "2026-10-23",
    roundIds: [session.id],
  };
  await repo.savePlan(plan, [session], [lexicon]);
  const data = await repo.read();
  expect(data.plans).toEqual([plan]);
  expect(data.lexiconHistory).toEqual([lexicon]);
  const target = await openRepository(crypto.randomUUID());
  await target.mergeBackup(parseBackup(serializeBackup(data)));
  expect((await target.read()).sessions[0].draft?.answer).toBe("app");
  expect((await target.read()).preferences.activePlanId).toBe("plan");
});
it("保存一次作答不清空历史表，不重写无关词表", async () => {
  const repo = await openRepository(crypto.randomUUID());
  await repo.importLexicon(parseLexicon(fixture));
  const clear = vi.spyOn(IDBObjectStore.prototype, "clear");
  const put = vi.spyOn(IDBObjectStore.prototype, "put");
  await repo.saveAttempt(attempt, feedback);
  expect(clear).not.toHaveBeenCalled();
  expect(
    put.mock.instances.filter((s) => (s as IDBObjectStore).name === "lexicons"),
  ).toHaveLength(0);
  clear.mockRestore();
  put.mockRestore();
});
it("编辑词表保留旧版本和记录，删除单份词表不删除历史作答", async () => {
  const repo = await openRepository(crypto.randomUUID());
  const old = parseLexicon(fixture);
  await repo.importLexicon(old);
  await repo.saveAttempt(attempt, feedback);
  const edited = {
    ...old,
    title: "新标题",
    contentVersion: "2",
    entries: old.entries.map((e, i) =>
      i === 0 ? { ...e, chinese: "苹果（水果）" } : e,
    ),
  };
  await repo.updateLexicon(edited, old.contentVersion);
  let data = await repo.read();
  expect(data.customLexicons[0].entries[0].id).toBe(old.entries[0].id);
  expect(data.lexiconHistory.some((l) => l.contentVersion === "1")).toBe(true);
  await repo.removeLexicon(old.id);
  data = await repo.read();
  expect(data.customLexicons).toHaveLength(0);
  expect(data.attempts).toHaveLength(1);
  expect(data.lexiconHistory.some((l) => l.contentVersion === "2")).toBe(true);
});
it("计划中的悬空轮次在恢复前被拒绝", () => {
  const data = emptySnapshot();
  expect(() =>
    validateSnapshot({
      ...data,
      plans: [
        {
          id: "p",
          title: "练习",
          kind: "course",
          createdDate: "2026-10-23",
          roundIds: ["missing"],
        },
      ],
    }),
  ).toThrow();
});
it("重拼后用旧页面快照翻题不会覆盖已经保存的巩固记录", async () => {
  const repo = await openRepository(crypto.randomUUID());
  await repo.saveAttempt(attempt, feedback);
  await repo.reinforce(feedback.id, attempt.entryId);
  await repo.saveSession({ ...feedback, index: 1, phase: "finished" });
  expect((await repo.read()).sessions[0].reinforced).toContain(attempt.entryId);
});
it("编辑词表后恢复已知旧版本备份不回滚词表，也不丢历史", async () => {
  const repo = await openRepository(crypto.randomUUID());
  const old = parseLexicon(fixture);
  await repo.importLexicon(old);
  const backup = parseBackup(serializeBackup(await repo.read()));
  await repo.updateLexicon(
    { ...old, title: "修订后", contentVersion: "2" },
    old.contentVersion,
  );
  await repo.mergeBackup(backup);
  expect((await repo.read()).customLexicons[0].title).toBe("修订后");
});
it("同一作答数下恢复更靠后的翻题状态及巩固，不停在旧反馈页", async () => {
  const a = await openRepository(crypto.randomUUID()),
    b = await openRepository(crypto.randomUUID());
  await a.saveAttempt(attempt, feedback);
  await b.mergeBackup(parseBackup(serializeBackup(await a.read())));
  await a.reinforce(feedback.id, attempt.entryId);
  await a.saveSession({ ...feedback, index: 1, phase: "finished" });
  await b.mergeBackup(parseBackup(serializeBackup(await a.read())));
  const s = (await b.read()).sessions[0];
  expect(s.index).toBe(1);
  expect(s.reinforced).toContain(attempt.entryId);
});
it("恢复明确更新的词表备份会采用修订版，恢复旧版不会回退", async () => {
  const current = await openRepository(crypto.randomUUID()),
    source = await openRepository(crypto.randomUUID());
  const old = parseLexicon(fixture);
  await current.importLexicon(old);
  await source.importLexicon(old);
  await source.updateLexicon(
    {
      ...old,
      title: "课堂修订",
      contentVersion: "2",
    },
    old.contentVersion,
  );
  await current.mergeBackup(parseBackup(serializeBackup(await source.read())));
  expect((await current.read()).customLexicons[0].title).toBe("课堂修订");
});
it("另一页面已修改词表时，旧编辑版本不能覆盖新内容", async () => {
  const name = crypto.randomUUID(),
    a = await openRepository(name),
    b = await openRepository(name),
    old = parseLexicon(fixture);
  await a.importLexicon(old);
  const fresh = {
    ...old,
    contentVersion: "A",
    entries: old.entries.map((e, i) =>
      i === 0 ? { ...e, chinese: "新中文" } : e,
    ),
  };
  await a.updateLexicon(fresh, old.contentVersion);
  await expect(
    b.updateLexicon(
      { ...old, title: "只改标题", contentVersion: "B" },
      old.contentVersion,
    ),
  ).rejects.toThrow();
  expect((await b.read()).customLexicons[0].entries[0].chinese).toBe("新中文");
});
it("显式重新导入已删除词表会清除删除标记，并恢复为使用中", async () => {
  const repo = await openRepository(crypto.randomUUID()),
    old = parseLexicon(fixture);
  await repo.importLexicon(old);
  await repo.patchPreferences({ archivedLexiconIds: [old.id] });
  await repo.removeLexicon(old.id);
  await repo.importLexicon(old);
  const data = await repo.read();
  expect(data.preferences.removedLexiconIds).not.toContain(old.id);
  expect(data.preferences.archivedLexiconIds).not.toContain(old.id);
});

it("偏好写入队列按调用顺序完成，最后一次选择不会被旧请求覆盖", async () => {
  const { createPreferenceQueue } =
    await import("../../src/storage/preference-queue");
  const order: string[] = [];
  const queue = createPreferenceQueue();
  const first = queue(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    order.push("教材-三年级");
  });
  const second = queue(async () => {
    order.push("教材-六年级");
  });
  await Promise.all([first, second]);
  expect(order).toEqual(["教材-三年级", "教材-六年级"]);
});
