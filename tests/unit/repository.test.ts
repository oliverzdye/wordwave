import { it, expect, vi } from "vitest";
import { openRepository } from "../../src/storage/repository";
import { parseLexicon } from "../../src/content/schema";
import { fixture } from "../fixtures/lexicon";
import { attempt, feedback } from "../fixtures/progress";
it("事件和会话一起保存，刷新及重复提交不增加次数", async () => {
  const name = crypto.randomUUID();
  const repo = await openRepository(name);
  await repo.importLexicon(parseLexicon(fixture));
  expect(await repo.saveAttempt(attempt, feedback)).toEqual({ durable: true });
  await repo.saveAttempt(attempt, feedback);
  const reopened = await openRepository(name);
  const data = await reopened.read();
  expect(data.attempts).toHaveLength(1);
  expect(data.sessions[0].phase).toBe("feedback");
});
it("同 ID 的冲突原子拒绝，不损坏原记录", async () => {
  const repo = await openRepository(crypto.randomUUID());
  await repo.saveAttempt(attempt, feedback);
  await expect(
    repo.saveAttempt({ ...attempt, answer: "different" }, feedback),
  ).rejects.toThrow();
  expect((await repo.read()).attempts[0].answer).toBe("appel");
});
it("存储不可用可继续并可读出所有会话数据", async () => {
  const spy = vi.spyOn(indexedDB, "open").mockImplementation(() => {
    throw new Error("blocked");
  });
  const repo = await openRepository(crypto.randomUUID());
  spy.mockRestore();
  expect(await repo.saveAttempt(attempt, feedback)).toEqual({ durable: false });
  expect((await repo.read()).attempts).toEqual([
    { ...attempt, recordedOrder: Date.parse(attempt.answeredAt) },
  ]);
});
it("写入中断时磁盘无半份记录，会话内仍能导出", async () => {
  const name = crypto.randomUUID();
  const repo = await openRepository(name);
  const original = IDBObjectStore.prototype.put;
  const spy = vi
    .spyOn(IDBObjectStore.prototype, "put")
    .mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore["put"]>
    ) {
      if (this.name === "sessions")
        throw new DOMException("quota", "QuotaExceededError");
      return original.apply(this, args);
    });
  expect(await repo.saveAttempt(attempt, feedback)).toEqual({ durable: false });
  spy.mockRestore();
  expect((await repo.read()).attempts).toHaveLength(1);
  const reopened = await openRepository(name);
  expect((await reopened.read()).attempts).toHaveLength(0);
  expect((await reopened.read()).sessions).toHaveLength(0);
});
it("真实设备时钟回退不提前既定复习日期", async () => {
  const { projectReview } = await import("../../src/learning/review");
  const repo = await openRepository(crypto.randomUUID());
  for (const day of ["2026-10-22", "2026-10-23", "2026-10-20"]) {
    const a = {
      ...attempt,
      id: day,
      sessionId: day,
      answeredAt: day + "T12:00:00.000Z",
      localDate: day,
      outcome: "independent" as const,
    };
    await repo.saveAttempt(a, { ...feedback, id: day, answers: [a] });
  }
  expect(
    projectReview((await repo.read()).attempts)[attempt.entryId].dueDate,
  ).toBe("2026-10-26");
});
it("跨自定义词库的重复词条 ID 原子拒绝", async () => {
  const repo = await openRepository(crypto.randomUUID());
  const a = parseLexicon({
    ...fixture,
    id: "custom:a",
    entries: [{ ...fixture.entries[0], id: "custom:a:b:w" }],
  });
  const b = parseLexicon({
    ...fixture,
    id: "custom:a:b",
    entries: [{ ...fixture.entries[0], id: "custom:a:b:w", english: "banana" }],
  });
  await repo.importLexicon(a);
  await expect(repo.importLexicon(b)).rejects.toThrow();
  expect((await repo.read()).customLexicons).toHaveLength(1);
});
