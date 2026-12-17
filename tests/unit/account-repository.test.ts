import { expect, it, vi } from "vitest";
import { openDB } from "idb";
import {
  accountDatabaseName,
  guestDatabaseName,
  mergeSnapshots,
  openRepository,
} from "../../src/storage/repository";
import { emptySnapshot, type Snapshot } from "../../src/storage/types";
import { attempt, feedback } from "../fixtures/progress";

function progressSnapshot(): Snapshot {
  return {
    ...emptySnapshot(),
    attempts: [attempt],
    sessions: [feedback],
  };
}

it("游客快照仅首次迁移，重复调用不重复合并", async () => {
  const name = accountDatabaseName(crypto.randomUUID());
  let repo = await openRepository(name);
  const guest = progressSnapshot();

  await expect(repo.migrateGuest(guest)).resolves.toEqual({
    durable: true,
    migrated: true,
  });
  const migrated = await repo.read();
  expect(migrated.attempts).toEqual([attempt]);
  expect(migrated.sessions).toEqual([feedback]);

  await repo.close();
  repo = await openRepository(name);
  await expect(repo.migrateGuest(guest)).resolves.toEqual({
    durable: true,
    migrated: false,
  });
  expect(await repo.read()).toEqual(migrated);
  await repo.close();
});

it("mergeSnapshots 幂等且不修改输入", () => {
  const current = progressSnapshot();
  const incomingAttempt = {
    ...attempt,
    id: "incoming:0",
    sessionId: "incoming",
  };
  const incoming: Snapshot = {
    ...emptySnapshot(),
    attempts: [incomingAttempt],
    sessions: [
      { ...feedback, id: "incoming", answers: [incomingAttempt] },
    ],
    preferences: { ...emptySnapshot().preferences, dailyGoal: 25 },
  };
  const currentBefore = structuredClone(current);
  const incomingBefore = structuredClone(incoming);

  const merged = mergeSnapshots(current, incoming);
  expect(merged.attempts).toHaveLength(2);
  expect(merged.sessions).toHaveLength(2);
  expect(merged.preferences).toEqual(current.preferences);
  const repeated = mergeSnapshots(merged, incoming);

  expect(current).toEqual(currentBefore);
  expect(incoming).toEqual(incomingBefore);
  expect(repeated).toEqual(merged);
});

it("subscribe 在成功写入后触发，退订后不再触发", async () => {
  const repo = await openRepository(accountDatabaseName(crypto.randomUUID()));
  const listener = vi.fn();
  const unsubscribe = repo.subscribe(listener);

  expect(listener).not.toHaveBeenCalled();
  await repo.patchPreferences({ dailyGoal: 20 });
  expect(listener).toHaveBeenCalledTimes(1);
  expect(listener).toHaveBeenCalledWith({ revision: expect.any(Number) });
  expect((await repo.read()).preferences.dailyGoal).toBe(20);

  unsubscribe();
  await repo.patchPreferences({ dailyGoal: 30 });
  expect(listener).toHaveBeenCalledTimes(1);
  expect((await repo.read()).preferences.dailyGoal).toBe(30);
  await repo.close();
});

it("游客和两个账号分库隔离，关闭后可重开原账号", async () => {
  const guestName = guestDatabaseName();
  const aName = accountDatabaseName(`a-${crypto.randomUUID()}`);
  const bName = accountDatabaseName(`b-${crypto.randomUUID()}`);
  const guest = await openRepository(guestName);
  const a = await openRepository(aName);
  const b = await openRepository(bName);

  await guest.patchPreferences({ dailyGoal: 11 });
  await a.patchPreferences({ dailyGoal: 22 });
  await b.patchPreferences({ dailyGoal: 33 });
  expect((await guest.read()).preferences.dailyGoal).toBe(11);
  expect((await a.read()).preferences.dailyGoal).toBe(22);
  expect((await b.read()).preferences.dailyGoal).toBe(33);

  await Promise.all([guest.close(), a.close(), b.close()]);
  const reopenedGuest = await openRepository(guestName);
  const reopenedA = await openRepository(aName);
  const reopenedB = await openRepository(bName);
  expect((await reopenedGuest.read()).preferences.dailyGoal).toBe(11);
  expect((await reopenedA.read()).preferences.dailyGoal).toBe(22);
  expect((await reopenedB.read()).preferences.dailyGoal).toBe(33);
  await Promise.all([
    reopenedGuest.close(),
    reopenedA.close(),
    reopenedB.close(),
  ]);
});

it("同 ID 不同内容的迁移冲突不提交标记，修正后可重试", async () => {
  const name = accountDatabaseName(crypto.randomUUID());
  let repo = await openRepository(name);
  await repo.saveAttempt(attempt, feedback);
  const conflictingAttempt = { ...attempt, answer: "different" };
  const conflictingGuest: Snapshot = {
    ...emptySnapshot(),
    attempts: [conflictingAttempt],
    sessions: [{ ...feedback, answers: [conflictingAttempt] }],
  };

  await expect(repo.migrateGuest(conflictingGuest)).rejects.toThrow();
  const afterConflict = await repo.read();
  expect(afterConflict.attempts).toHaveLength(1);
  expect(afterConflict.attempts[0].answer).toBe("appel");
  const db = await openDB(name);
  expect(await db.get("settings", "guest-migrated")).toBeUndefined();
  db.close();

  await repo.close();
  repo = await openRepository(name);
  await expect(repo.migrateGuest(progressSnapshot())).resolves.toEqual({
    durable: true,
    migrated: true,
  });
  const retried = await repo.read();
  expect(retried.attempts).toHaveLength(1);
  expect(retried.attempts[0].answer).toBe("appel");
  await repo.close();
});
