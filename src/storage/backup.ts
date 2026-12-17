import { z } from "zod";
import { lexiconSchema } from "../content/schema";
import type { Backup, Snapshot } from "./types";
import { IntegrityError, equal } from "./types";
import { coachSessionSchema } from "./coach-schema";
import { dailyGoalSchema } from "./daily-goal";
/**
 * 当前写入的快照格式版本。新增字段（favorites、reviewScope、selectionUpdatedAt）
 * 都带默认值，本版本仍能读旧快照；旧客户端只认 1|2，会在版本检查处干净地拒绝
 * 新备份和带版本标记的云端文档，不会把未知字段当成数据损坏。
 */
export const SNAPSHOT_SCHEMA_VERSION = 3;
const id = z.string().min(1).max(180);
export const attemptSchema = z
  .object({
    id,
    sessionId: id,
    entryId: id,
    lexiconId: id,
    contentVersion: id,
    answeredAt: z.iso.datetime(),
    recordedOrder: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER)
      .optional(),
    localDate: z.iso.date(),
    outcome: z.enum(["independent", "incorrect", "assisted"]),
    answer: z.string().min(1).max(300),
    correctness: z.enum(["correct", "incorrect", "unanswered"]).optional(),
    help: z.enum(["none", "initial", "answer"]).optional(),
    targetMatched: z.boolean().optional(),
  })
  .strict();
export const sessionSchema = z
  .object({
    id,
    lexiconId: id,
    contentVersion: id,
    queue: z.array(id).min(1),
    index: z.number().int().nonnegative(),
    answers: z.array(attemptSchema),
    assisted: z.boolean(),
    phase: z.enum(["answering", "feedback", "finished"]),
    draft: z
      .object({
        entryId: id,
        answer: z.string().max(300),
        retry: z.string().max(300),
      })
      .strict()
      .optional(),
    reinforced: z.array(id).optional(),
    mode: z.enum(["practice", "reinforcement"]).optional(),
  })
  .strict();
const preferencesSchema = z
  .object({
    selectedBookId: id.nullable(),
    includeKinds: z.array(z.enum(["word", "phrase", "properNoun", "play"])),
    shuffle: z.boolean(),
    activeSessionId: id.nullable(),
    pendingRoundIds: z.array(id),
    activePlanId: id.nullable().default(null),
    selectedUnitId: id.nullable().default(null),
    selectedGrade: z.number().int().min(3).max(6).default(3),
    dailyGoal: dailyGoalSchema.default(10),
    archivedLexiconIds: z.array(id).default([]),
    removedLexiconIds: z.array(id).default([]),
    reviewScope: z.enum(["current", "all"]).default("current"),
    selectionUpdatedAt: z.iso.datetime().nullable().default(null),
  })
  .strict();
const rewardsSchema = z
  .object({
    goalMetDates: z.array(z.iso.date()).max(10000).default([]),
  })
  .strict();
export const snapshotSchema = z
  .object({
    coachSessions: z.array(coachSessionSchema).max(20000).default([]),
    attempts: z.array(attemptSchema).max(50000),
    sessions: z.array(sessionSchema).max(20000),
    customLexicons: z.array(lexiconSchema).max(100),
    lexiconHistory: z.array(lexiconSchema).max(2000).default([]),
    plans: z
      .array(
        z
          .object({
            id,
            title: z.string().min(1).max(300),
            kind: z.enum(["course", "daily", "review", "remedial"]),
            createdDate: z.iso.date(),
            roundIds: z.array(id).min(1).max(2000),
            parentPlanId: id.optional(),
            automatic: z.boolean().optional(),
          })
          .strict(),
      )
      .max(20000)
      .default([]),
    rewards: rewardsSchema.default({ goalMetDates: [] }),
    favorites: z.array(id).max(5000).default([]),
    preferences: preferencesSchema,
  })
  .strict();
const backupSchema = z
  .object({
    format: z.literal("wordsslash-backup"),
    schemaVersion: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    exportedAt: z.iso.datetime(),
    data: snapshotSchema,
  })
  .strict();
export function validateSnapshot(value: unknown): Snapshot {
  const data = snapshotSchema.parse(value);
  for (const list of [
    data.attempts,
    data.sessions,
    data.customLexicons,
    data.plans,
    data.coachSessions,
  ])
    if (new Set(list.map((x) => x.id)).size !== list.length)
      throw new IntegrityError("文件含重复 ID");
  const attempts = new Map(data.attempts.map((x) => [x.id, x]));
  for (const session of data.coachSessions) {
    const lexicon = [...data.lexiconHistory, ...data.customLexicons].find(
      (l) =>
        l.id === session.lexiconId &&
        l.contentVersion === session.contentVersion,
    );
    if (
      !lexicon ||
      session.queue.some(
        (id) =>
          !lexicon.entries.some(
            (e) => e.id === id && e.unitId === session.unitId,
          ),
      )
    )
      throw new IntegrityError("听写记录缺少对应的教材单元");
  }
  const sessions = new Map(data.sessions.map((s) => [s.id, s]));
  const plans = new Map(data.plans.map((p) => [p.id, p]));
  for (const p of data.plans) {
    if (
      new Set(p.roundIds).size !== p.roundIds.length ||
      p.roundIds.some((id) => !sessions.has(id))
    )
      throw new IntegrityError("计划中的练习不存在");
    const visited = new Set([p.id]);
    let parent = p.parentPlanId;
    while (parent) {
      if (visited.has(parent) || !plans.has(parent))
        throw new IntegrityError("计划关联有误");
      visited.add(parent);
      parent = plans.get(parent)!.parentPlanId;
    }
  }
  if (
    data.preferences.activePlanId &&
    !plans.has(data.preferences.activePlanId)
  )
    throw new IntegrityError("当前计划不存在");
  if (
    new Set(data.lexiconHistory.map((l) => l.id + "@" + l.contentVersion))
      .size !== data.lexiconHistory.length
  )
    throw new IntegrityError("词表版本重复");
  for (const s of data.sessions) {
    if (s.draft && s.draft.entryId !== s.queue[s.index])
      throw new IntegrityError("输入草稿不属于当前题目");
    if (s.reinforced?.some((id) => !s.answers.some((a) => a.entryId === id)))
      throw new IntegrityError("巩固记录不属于已答题目");
    const count = s.phase === "feedback" ? s.index + 1 : s.index;
    if (
      s.answers.length !== count ||
      s.index > s.queue.length ||
      (s.phase === "finished") !== (s.index === s.queue.length) ||
      new Set(s.queue).size !== s.queue.length
    )
      throw new IntegrityError("练习进度不完整");
    s.answers.forEach((a, i) => {
      if (
        !equal(attempts.get(a.id), a) ||
        a.sessionId !== s.id ||
        a.entryId !== s.queue[i] ||
        a.lexiconId !== s.lexiconId ||
        a.contentVersion !== s.contentVersion
      )
        throw new IntegrityError("作答引用不一致");
    });
  }
  for (const a of data.attempts)
    if (!sessions.get(a.sessionId)?.answers.some((x) => x.id === a.id))
      throw new IntegrityError("记录缺少对应练习");
  if (data.customLexicons.some((x) => x.origin !== "custom"))
    throw new IntegrityError("备份不得导入官方词库");
  const entryIds = data.customLexicons.flatMap((l) =>
    l.entries.map((e) => e.id),
  );
  if (new Set(entryIds).size !== entryIds.length)
    throw new IntegrityError("不同词库含相同词条 ID，已取消导入");
  if (
    data.preferences.activeSessionId &&
    !sessions.has(data.preferences.activeSessionId)
  )
    throw new IntegrityError("当前练习不存在");
  if (data.preferences.pendingRoundIds.some((id) => !sessions.has(id)))
    throw new IntegrityError("后续练习不存在");
  return data;
}
export function validateBackup(value: unknown): Backup {
  try {
    const result = backupSchema.parse(value);
    return { ...result, data: validateSnapshot(result.data) };
  } catch (error) {
    throw new IntegrityError(
      "无法导入备份：格式、版本或记录引用有误。" +
        (error instanceof IntegrityError ? error.message : ""),
    );
  }
}
const maxFileBytes = 5 * 1024 * 1024;
function readFile(json: string): unknown {
  if (new TextEncoder().encode(json).byteLength > maxFileBytes)
    throw new IntegrityError("单个文件超过 5 MiB，请使用应用导出的分片备份");
  try {
    return JSON.parse(json);
  } catch {
    throw new IntegrityError("无法导入备份：JSON 格式有误");
  }
}
export function parseBackup(json: string): Backup {
  return validateBackup(readFile(json));
}
export function serializeBackup(snapshot: Snapshot): string {
  return JSON.stringify(
    {
      format: "wordsslash-backup",
      schemaVersion: SNAPSHOT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data: validateSnapshot(snapshot),
    },
    null,
    2,
  );
}
export function summarizeBackup(backup: Backup) {
  return {
    attempts: backup.data.attempts.length,
    sessions: backup.data.sessions.length,
    lexicons: backup.data.customLexicons.length,
    coachRounds: backup.data.coachSessions.length,
  };
}
const partSchema = z
  .object({
    format: z.literal("wordslash-backup-part"),
    schemaVersion: z.literal(1),
    backupId: z.uuid(),
    partIndex: z.number().int().nonnegative(),
    totalParts: z.number().int().positive(),
    payload: z.string(),
  })
  .strict();
export function serializeBackupFiles(
  snapshot: Snapshot,
): { name: string; content: string }[] {
  const json = serializeBackup(snapshot);
  const name = "wordtide-backup-" + new Date().toISOString().slice(0, 10);
  if (new TextEncoder().encode(json).byteLength <= maxFileBytes)
    return [{ name: name + ".json", content: json }];
  const chunkSize = 1024 * 1024;
  const totalParts = Math.ceil(json.length / chunkSize);
  const backupId = crypto.randomUUID();
  return Array.from({ length: totalParts }, (_, partIndex) => ({
    name: `${name}-${backupId.slice(0, 8)}-part-${partIndex + 1}-of-${totalParts}.json`,
    content: JSON.stringify({
      format: "wordslash-backup-part",
      schemaVersion: 1,
      backupId,
      partIndex,
      totalParts,
      payload: json.slice(partIndex * chunkSize, (partIndex + 1) * chunkSize),
    }),
  }));
}
export function parseBackupFiles(json: string[]): Backup {
  if (!json.length) throw new IntegrityError("请选择备份文件");
  const values = json.map(readFile);
  if (
    values.length === 1 &&
    (values[0] as { format?: string })?.format === "wordsslash-backup"
  )
    return validateBackup(values[0]);
  const parsed = z.array(partSchema).safeParse(values);
  if (!parsed.success)
    throw new IntegrityError("请一次选择同一份备份的全部分片文件");
  const parts = parsed.data;
  const first = parts[0];
  if (
    parts.length !== first.totalParts ||
    new Set(parts.map((p) => p.partIndex)).size !== parts.length ||
    parts.some(
      (p) =>
        p.backupId !== first.backupId ||
        p.totalParts !== first.totalParts ||
        p.partIndex >= first.totalParts,
    )
  )
    throw new IntegrityError(
      "备份分片缺失、重复或不属于同一份备份；尚未导入任何记录",
    );
  try {
    return validateBackup(
      JSON.parse(
        parts
          .sort((a, b) => a.partIndex - b.partIndex)
          .map((p) => p.payload)
          .join(""),
      ),
    );
  } catch {
    throw new IntegrityError("备份分片内容损坏；尚未导入任何记录");
  }
}
