import { expect, it } from "vitest";
import { openRepository } from "../../src/storage/repository";
import { openDatabase } from "../../src/storage/db";

it("旧标签页占用数据库时给出恢复提示，关闭后升级且保留旧记录", async () => {
  const name = crypto.randomUUID();
  const legacy = await new Promise<IDBDatabase>((resolve) => {
    const request = indexedDB.open(name, 3);
    request.onupgradeneeded = () => {
      for (const store of [
        "attempts",
        "sessions",
        "lexicons",
        "settings",
        "plans",
        "history",
        "rewards",
      ])
        request.result.createObjectStore(store);
    };
    request.onsuccess = () => resolve(request.result);
  });
  try {
    await expect(openRepository(name)).rejects.toThrow("关闭其他");
  } finally {
    legacy.close();
  }
  const repo = await openRepository(name);
  expect(repo.durable).toBe(true);
  expect((await repo.read()).coachSessions).toEqual([]);
});

it("后续升级时主动关闭本页旧连接，不阻塞新版本", async () => {
  const name = crypto.randomUUID();
  await openDatabase(name);
  const next = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 5);
    request.onblocked = () => reject(new Error("旧连接仍在阻塞"));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  expect(next.version).toBe(5);
  next.close();
});
