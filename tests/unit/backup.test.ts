import { it, expect } from "vitest";
import { openRepository } from "../../src/storage/repository";
import {
  parseBackup,
  serializeBackup,
  SNAPSHOT_SCHEMA_VERSION,
} from "../../src/storage/backup";
import { emptySnapshot } from "../../src/storage/types";
import { attempt, feedback } from "../fixtures/progress";
it("备份往返并重复导入去重", async () => {
  const repo = await openRepository(crypto.randomUUID());
  await repo.saveAttempt(attempt, feedback);
  const backup = parseBackup(serializeBackup(await repo.read()));
  const target = await openRepository(crypto.randomUUID());
  await target.mergeBackup(backup);
  await target.mergeBackup(backup);
  expect(await target.read()).toEqual(await repo.read());
});
it("坏 JSON、版本、悬空引用、超限文件拒绝", async () => {
  const repo = await openRepository(crypto.randomUUID());
  await repo.saveAttempt(attempt, feedback);
  const backup = JSON.parse(serializeBackup(await repo.read()));
  expect(() => parseBackup("{")).toThrow();
  expect(() =>
    parseBackup(JSON.stringify({ ...backup, schemaVersion: 99 })),
  ).toThrow();
  expect(() =>
    parseBackup(
      JSON.stringify({ ...backup, data: { ...backup.data, attempts: [] } }),
    ),
  ).toThrow();
  expect(() => parseBackup("x".repeat(5 * 1024 * 1024 + 1))).toThrow();
});
it("合并冲突整批拒绝，原 snapshot 不变", async () => {
  const repo = await openRepository(crypto.randomUUID());
  await repo.saveAttempt(attempt, feedback);
  const before = await repo.read();
  const backup = parseBackup(serializeBackup(before));
  backup.data.attempts[0].answer = "changed";
  backup.data.sessions[0].answers[0].answer = "changed";
  await expect(repo.mergeBackup(backup)).rejects.toThrow();
  expect(await repo.read()).toEqual(before);
});
it("大型备份分片后完整恢复，缺片不写入", async () => {
  const { serializeBackupFiles, parseBackupFiles } =
    await import("../../src/storage/backup");
  const { emptySnapshot } = await import("../../src/storage/types");
  const data = emptySnapshot();
  for (let i = 0; i < 6000; i++) {
    const a = { ...attempt, id: "event" + i, sessionId: "session" + i };
    data.attempts.push(a);
    data.sessions.push({ ...feedback, id: a.sessionId, answers: [a] });
  }
  const files = serializeBackupFiles(data);
  expect(files.length).toBeGreaterThan(1);
  expect(
    files.every(
      (f) => new TextEncoder().encode(f.content).byteLength <= 5 * 1024 * 1024,
    ),
  ).toBe(true);
  const restored = parseBackupFiles(files.map((f) => f.content).reverse());
  expect(restored.data.attempts).toHaveLength(6000);
  expect(() =>
    parseBackupFiles(files.slice(1).map((f) => f.content)),
  ).toThrow();
  expect(() =>
    parseBackupFiles([
      ...files.slice(1).map((f) => f.content),
      files[1].content,
    ]),
  ).toThrow();
  const mixed = files.map((f) => f.content);
  const part = JSON.parse(mixed[0]);
  part.backupId = crypto.randomUUID();
  mixed[0] = JSON.stringify(part);
  expect(() => parseBackupFiles(mixed)).toThrow();
  const repo = await openRepository(crypto.randomUUID());
  await repo.mergeBackup(restored);
  expect((await repo.read()).attempts).toHaveLength(6000);
});
it("旧备份缺少记录顺序时，与新版记录合并仍去重且保留顺序", async () => {
  const repo = await openRepository(crypto.randomUUID());
  await repo.saveAttempt(attempt, feedback);
  const before = await repo.read();
  const legacy = parseBackup(serializeBackup(before));
  delete legacy.data.attempts[0].recordedOrder;
  delete legacy.data.sessions[0].answers[0].recordedOrder;
  await repo.mergeBackup(legacy);
  expect(await repo.read()).toEqual(before);
});
it("导出带当前格式版本，旧版本备份缺新字段时按默认值导入", () => {
  const json = JSON.parse(serializeBackup(emptySnapshot()));
  expect(json.schemaVersion).toBe(SNAPSHOT_SCHEMA_VERSION);

  const legacy = structuredClone(json);
  legacy.schemaVersion = 2;
  delete legacy.data.favorites;
  delete legacy.data.preferences.reviewScope;
  delete legacy.data.preferences.selectionUpdatedAt;
  const parsed = parseBackup(JSON.stringify(legacy));
  expect(parsed.schemaVersion).toBe(2);
  expect(parsed.data.favorites).toEqual([]);
  expect(parsed.data.preferences.reviewScope).toBe("current");
  expect(parsed.data.preferences.selectionUpdatedAt).toBeNull();
});
