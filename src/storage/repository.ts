import { UserMessageError } from "../app/messages";
import type { IDBPDatabase } from "idb";
import type { Attempt, Session, LearningPlan } from "../learning/types";
import type { Lexicon } from "../content/types";
import { parseLexicon } from "../content/schema";
import { DatabaseBlockedError, openDatabase, readTransaction, writeTransaction, stores } from "./db";
import { validateSnapshot, validateBackup } from "./backup";
import type { CoachSession } from "../learning/coach";
import { mergeCoachSessions } from "./coach-schema";
import {
  emptySnapshot,
  IntegrityError,
  equal,
  type Snapshot,
  type Backup,
} from "./types";
import {
  mergeRewards,
  updateRewardsAfterAttempt,
} from "../learning/rewards";
export interface RepositoryChange {
  revision: number;
  kind?: "clear";
}
export interface MigrationResult {
  durable: boolean;
  migrated: boolean;
}
export interface Repository {
  saveCoachSession(session: CoachSession, lexicon?: Lexicon): Promise<{ durable: boolean }>;
  subscribe(listener: (change: RepositoryChange) => void): () => void;
  migrateGuest(snapshot: Snapshot): Promise<MigrationResult>;
  close(): Promise<void>;
  readonly durable: boolean;
  read(): Promise<Snapshot>;
  saveAttempt(
    attempt: Attempt,
    session: Session,
  ): Promise<{ durable: boolean }>;
  saveSession(session: Session): Promise<{ durable: boolean }>;
  patchPreferences(
    value: Partial<Snapshot["preferences"]>,
  ): Promise<{ durable: boolean }>;
  savePreferences(
    value: Snapshot["preferences"],
  ): Promise<{ durable: boolean }>;
  /** 覆盖收藏列表（收藏随快照一起备份与云同步）。 */
  saveFavorites(ids: string[]): Promise<{ durable: boolean }>;
  setFavorite(id: string, selected: boolean): Promise<{ durable: boolean }>;
  importLexicon(lexicon: Lexicon): Promise<{ durable: boolean }>;
  mergeBackup(backup: Backup): Promise<{ durable: boolean }>;
  savePlan(
    plan: LearningPlan,
    sessions: Session[],
    lexicons: Lexicon[],
  ): Promise<{ durable: boolean }>;
  updateLexicon(
    lexicon: Lexicon,
    expectedContentVersion: string,
  ): Promise<{ durable: boolean }>;
  removeLexicon(id: string): Promise<{ durable: boolean }>;
  saveDraft(
    sessionId: string,
    index: number,
    draft: NonNullable<Session["draft"]>,
  ): Promise<{ durable: boolean }>;
  reinforce(sessionId: string, entryId: string): Promise<{ durable: boolean }>;
  // 从云端拉取的快照合并进本地（与 mergeBackup 同逻辑，跳过外层 Backup 校验）
  mergeSnapshot(snapshot: Snapshot): Promise<{ durable: boolean }>;
  clear(): Promise<void>;
}
function immutableMerge<T extends { id: string }>(
  current: T[],
  incoming: T[],
): T[] {
  const map = new Map(current.map((x) => [x.id, x]));
  for (const x of incoming) {
    if (map.has(x.id) && !equal(map.get(x.id), x))
      throw new IntegrityError("存在相同 ID 的不同内容，已取消导入");
    map.set(x.id, x);
  }
  return [...map.values()];
}
function mergeHistory(current: Lexicon[], incoming: Lexicon[]): Lexicon[] {
  const map = new Map(current.map((l) => [l.id + "@" + l.contentVersion, l]));
  for (const l of incoming) {
    const key = l.id + "@" + l.contentVersion;
    if (map.has(key) && !equal(map.get(key), l))
      throw new IntegrityError("同一词表版本的内容冲突");
    map.set(key, l);
  }
  return [...map.values()];
}
function putSession(data: Snapshot, s: Session) {
  const events = new Map(data.attempts.map((a) => [a.id, a]));
  s = {
    ...s,
    answers: s.answers.map((a) => reconcileAttempt(events.get(a.id), a)),
  };
  const old = data.sessions.find((x) => x.id === s.id);
  if (old && (old.answers.length > s.answers.length || old.index > s.index))
    throw new IntegrityError("此练习已在另一页面更新，请刷新后继续");
  s = {
    ...s,
    reinforced: [
      ...new Set([...(old?.reinforced ?? []), ...(s.reinforced ?? [])]),
    ],
    draft: old?.index === s.index ? (old.draft ?? s.draft) : s.draft,
    assisted: old?.index === s.index ? old.assisted || s.assisted : s.assisted,
  };
  return {
    ...data,
    sessions: [...data.sessions.filter((x) => x.id !== s.id), s],
  };
}
function reconcileAttempt(
  existing: Attempt | undefined,
  incoming: Attempt,
): Attempt {
  if (!existing) return incoming;
  if (
    !equal(
      { ...existing, recordedOrder: undefined },
      { ...incoming, recordedOrder: undefined },
    ) ||
    (existing.recordedOrder !== undefined &&
      incoming.recordedOrder !== undefined &&
      existing.recordedOrder !== incoming.recordedOrder)
  )
    throw new IntegrityError("存在相同 ID 的不同作答，已取消保存");
  return existing.recordedOrder === undefined ? incoming : existing;
}
/**
 * 教材/单元/每日目标是跨设备共享的选择：远端更新时间更晚时采用远端，
 * 其余本机状态（进行中的计划与会话）保持不变。
 */
function mergeSelection(
  local: Snapshot["preferences"],
  incoming: Snapshot["preferences"],
): Snapshot["preferences"] {
  const localAt = local.selectionUpdatedAt
    ? Date.parse(local.selectionUpdatedAt)
    : 0;
  const incomingAt = incoming.selectionUpdatedAt
    ? Date.parse(incoming.selectionUpdatedAt)
    : 0;
  if (!(incomingAt > localAt)) return local;
  return {
    ...local,
    selectedBookId: incoming.selectedBookId,
    selectedUnitId: incoming.selectedUnitId,
    selectedGrade: incoming.selectedGrade,
    dailyGoal: incoming.dailyGoal,
    reviewScope: incoming.reviewScope,
    selectionUpdatedAt: incoming.selectionUpdatedAt,
  };
}
// 合并备份/快照到当前快照（mergeBackup 与 mergeSnapshot 共用）
function applyBackupMerge(data: Snapshot, backup: Backup): Snapshot {
  const eventMap = new Map(data.attempts.map((a) => [a.id, a]));
  for (const a of backup.data.attempts)
    eventMap.set(a.id, reconcileAttempt(eventMap.get(a.id), a));
  const attempts = [...eventMap.values()];
  const lexiconHistory = mergeHistory(
    mergeHistory(data.lexiconHistory, backup.data.lexiconHistory),
    [...data.customLexicons, ...backup.data.customLexicons],
  );
  const customLexicons = [...data.customLexicons];
  for (const incoming of backup.data.customLexicons) {
    if (data.preferences.removedLexiconIds.includes(incoming.id)) continue;
    const existing = customLexicons.find((l) => l.id === incoming.id);
    if (!existing) customLexicons.push(incoming);
    else if (!equal(existing, incoming)) {
      if (data.lexiconHistory.some((l) => equal(l, incoming))) continue;
      if (backup.data.lexiconHistory.some((l) => equal(l, existing)))
        customLexicons[customLexicons.indexOf(existing)] = incoming;
      else
        throw new IntegrityError(
          "词表存在不同修订，请先分别下载备份后再核对",
        );
    }
  }
  const canonical = (s: Session) => ({
    ...s,
    answers: s.answers.map((a) => eventMap.get(a.id)!),
  });
  const sessions = data.sessions.map(canonical);
  for (const original of backup.data.sessions) {
    const incoming = canonical(original);
    const existing = sessions.find((s) => s.id === incoming.id);
    if (!existing) sessions.push(incoming);
    else {
      const shorter =
        incoming.answers.length < existing.answers.length
          ? incoming
          : existing;
      const longer = shorter === incoming ? existing : incoming;
      if (
        !equal(incoming.queue, existing.queue) ||
        incoming.lexiconId !== existing.lexiconId ||
        incoming.contentVersion !== existing.contentVersion ||
        shorter.answers.some((a, i) => !equal(a, longer.answers[i]))
      )
        throw new IntegrityError("会话记录冲突");
      const reinforced = [
        ...new Set([
          ...(existing.reinforced ?? []),
          ...(incoming.reinforced ?? []),
        ]),
      ];
      if (
        incoming.answers.length > existing.answers.length ||
        incoming.index > existing.index
      )
        Object.assign(existing, incoming);
      else if (incoming.index === existing.index)
        existing.assisted ||= incoming.assisted;
      if (existing.reinforced !== undefined || incoming.reinforced !== undefined)
        existing.reinforced = reinforced;
    }
  }
  const plans = immutableMerge(data.plans, backup.data.plans);
  const empty =
    !data.coachSessions.length &&
    !data.attempts.length &&
    !data.sessions.length &&
    !data.customLexicons.length &&
    equal(data.preferences, emptySnapshot().preferences);
  return {
    ...data,
    coachSessions: mergeCoachSessions(data.coachSessions, backup.data.coachSessions),
    attempts,
    sessions,
    customLexicons,
    plans,
    lexiconHistory,
    rewards: mergeRewards(data.rewards, backup.data.rewards),
    favorites: [...new Set([...data.favorites, ...backup.data.favorites])],
    preferences: empty
      ? backup.data.preferences
      : mergeSelection(data.preferences, backup.data.preferences),
  };
}
// 纯合并入口供备份、云端冲突和游客迁移共用，不修改任何输入快照。
export function mergeSnapshots(current: Snapshot, incoming: Snapshot): Snapshot {
  return applyBackupMerge(structuredClone(current), {
    format: "wordsslash-backup",
    schemaVersion: 2,
    exportedAt: new Date(0).toISOString(),
    data: structuredClone(incoming),
  });
}
export function guestDatabaseName() {
  return "wordtide-v1";
}
export function accountDatabaseName(userId: string) {
  return "wordtide-user-" + userId;
}
export async function openRepository(
  name = guestDatabaseName(),
): Promise<Repository> {
  let db: IDBPDatabase | undefined;
  let memory = emptySnapshot();
  let durable = true;
  let revision = -1;
  let chain = Promise.resolve();
  let closing = false;
  let memoryGuestMigrated = false;
  const listeners = new Set<(change: RepositoryChange) => void>();
  try {
    db = await openDatabase(name);
    const tx = db.transaction(stores, "readwrite");
    const original = await readTransaction(tx);
    memory = validateSnapshot(original);
    revision = (await tx.objectStore("settings").get("revision")) ?? 0;
    if (!equal(memory, original)) {
      await writeTransaction(tx, memory, original);
      revision++;
      await tx.objectStore("settings").put(revision, "revision");
    }
    await tx.done;
  } catch (error) {
    if (error instanceof DatabaseBlockedError) throw error;
    durable = false;
    db?.close();
    db = undefined;
  }
  async function mutate(
    fn: (data: Snapshot) => Snapshot,
    migration?: { guest: true; migrated: { value: boolean } },
    changeKind?: "clear",
  ) {
    if (closing) throw new Error("学习身份正在切换，请稍后重试。");
    let result = { durable };
    const task = chain.then(async () => {
      let next: Snapshot | undefined;
      if (db) {
        const tx = db.transaction(stores, "readwrite");
        try {
          const diskRevision =
            (await tx.objectStore("settings").get("revision")) ?? 0;
          const current =
            diskRevision === revision
              ? memory
              : validateSnapshot(await readTransaction(tx));
          memory = current;
          if (migration) {
            const migrated = await tx.objectStore("settings").get("guest-migrated");
            if (migrated) return;
          }
          next = validateSnapshot(fn(structuredClone(current)));
          await writeTransaction(tx, next, current);
          if (migration) {
            await tx.objectStore("settings").put(true, "guest-migrated");
            migration.migrated.value = true;
          }
          await tx.objectStore("settings").put(diskRevision + 1, "revision");
          await tx.done;
          revision = diskRevision + 1;
          memory = next;
        } catch (error) {
          try {
            tx.abort();
          } catch {
            /* transaction already aborted */
          }
          await tx.done.catch(() => {});
          if (
            error instanceof IntegrityError ||
            error instanceof UserMessageError ||
            (error instanceof Error && error.name === "ZodError")
          )
            throw error;
          durable = false;
          db.close();
          db = undefined;
          memory = next ?? validateSnapshot(fn(structuredClone(memory)));
          revision++;
          if (migration) {
            memoryGuestMigrated = true;
            migration.migrated.value = true;
          }
        }
      } else {
        if (migration && memoryGuestMigrated) return;
        const nextMemory = validateSnapshot(fn(structuredClone(memory)));
        if (migration) {
          memoryGuestMigrated = true;
          migration.migrated.value = true;
        }
        memory = nextMemory;
        revision++;
      }
      result = { durable };
      for (const listener of listeners) {
        try {
          listener(changeKind ? { revision, kind: changeKind } : { revision });
        } catch {
          /* 同步监听失败不影响本机学习写入 */
        }
      }
    });
    chain = task.catch(() => {});
    await task;
    return result;
  }
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async migrateGuest(snapshot) {
      const guest = validateSnapshot(snapshot);
      const migrated = { value: false };
      const result = await mutate(
        (data) => mergeSnapshots(data, guest),
        { guest: true, migrated },
      );
      return { ...result, migrated: migrated.value };
    },
    async close() {
      closing = true;
      await chain;
      db?.close();
      db = undefined;
      listeners.clear();
    },
    saveCoachSession(session, lexicon) {
      return mutate((data) => {
        const existing = data.coachSessions.find((s) => s.id === session.id);
        if (existing && existing.revision > session.revision)
          throw new IntegrityError("听写已在另一页面更新，请重新进入后继续。");
        return {
          ...data,
          coachSessions: mergeCoachSessions(data.coachSessions, [session], "save"),
          lexiconHistory: lexicon ? mergeHistory(data.lexiconHistory, [lexicon]) : data.lexiconHistory,
        };
      });
    },
    get durable() {
      return durable;
    },
    async read() {
      await chain;
      if (db) {
        try {
          const tx = db.transaction(stores);
          const diskRevision =
            (await tx.objectStore("settings").get("revision")) ?? 0;
          if (diskRevision !== revision)
            memory = validateSnapshot(await readTransaction(tx));
          revision = diskRevision;
          await tx.done;
        } catch {
          durable = false;
          db.close();
          db = undefined;
        }
      }
      return structuredClone(memory);
    },
    saveAttempt(a, s) {
      return mutate((data) => {
        const existing = data.attempts.find((x) => x.id === a.id);
        const lastOrder = data.attempts.reduce(
          (max, x) =>
            Math.max(max, x.recordedOrder ?? Date.parse(x.answeredAt)),
          0,
        );
        const event = existing
          ? reconcileAttempt(existing, a)
          : {
              ...a,
              recordedOrder: Math.max(Date.parse(a.answeredAt), lastOrder + 1),
            };
        return updateRewardsAfterAttempt(
          putSession(
            {
              ...data,
              attempts: [...data.attempts.filter((x) => x.id !== a.id), event],
            },
            s,
          ),
        );
      });
    },
    saveSession(s) {
      return mutate((data) => putSession(data, s));
    },
    patchPreferences(patch) {
      return mutate((data) => ({
        ...data,
        preferences: { ...data.preferences, ...patch },
      }));
    },
    savePreferences(preferences) {
      return mutate((data) => ({ ...data, preferences }));
    },
    setFavorite(id, selected) {
      // Merge one intent into the latest IndexedDB revision. Replacing the
      // whole list from a stale tab would silently discard newer bookmarks.
      return mutate((data) => {
        const favorites = new Set(data.favorites);
        if (selected) favorites.add(id);
        else favorites.delete(id);
        if (favorites.size > 5000) throw new UserMessageError("收藏已满，请先取消部分收藏。");
        return { ...data, favorites: [...favorites] };
      });
    },
    saveFavorites(ids) {
      return mutate((data) => ({
        ...data,
        favorites: [...new Set(ids)].slice(0, 5000),
      }));
    },
    importLexicon(value) {
      const lexicon = parseLexicon(value);
      if (lexicon.origin !== "custom")
        return Promise.reject(new IntegrityError("只支持导入自定义词库"));
      return mutate((data) => ({
        ...data,
        customLexicons: immutableMerge(data.customLexicons, [lexicon]),
        preferences: {
          ...data.preferences,
          removedLexiconIds: data.preferences.removedLexiconIds.filter(
            (id) => id !== lexicon.id,
          ),
          archivedLexiconIds: data.preferences.archivedLexiconIds.filter(
            (id) => id !== lexicon.id,
          ),
        },
      }));
    },
    saveDraft(sessionId, index, draft) {
      return mutate((data) => {
        const s = data.sessions.find((s) => s.id === sessionId);
        if (!s || s.index !== index || s.phase === "finished") return data;
        return {
          ...data,
          sessions: data.sessions.map((x) =>
            x.id === s.id ? { ...s, draft } : x,
          ),
        };
      });
    },
    reinforce(sessionId, entryId) {
      return mutate((data) => {
        const s = data.sessions.find((s) => s.id === sessionId);
        if (!s || !s.answers.some((a) => a.entryId === entryId)) return data;
        return putSession(data, {
          ...s,
          reinforced: [...new Set([...(s.reinforced ?? []), entryId])],
        });
      });
    },
    savePlan(plan, sessions, lexicons) {
      return mutate((data) => ({
        ...data,
        plans: immutableMerge(data.plans, [plan]),
        sessions: immutableMerge(data.sessions, sessions),
        lexiconHistory: mergeHistory(data.lexiconHistory, lexicons),
        preferences: {
          ...data.preferences,
          activePlanId: plan.id,
          activeSessionId: sessions[0].id,
          pendingRoundIds: sessions.slice(1).map((s) => s.id),
        },
      }));
    },
    updateLexicon(value, expectedContentVersion) {
      const lexicon = parseLexicon(value);
      return mutate((data) => {
        const old = data.customLexicons.find((l) => l.id === lexicon.id);
        if (
          !old ||
          lexicon.origin !== "custom" ||
          old.contentVersion !== expectedContentVersion ||
          lexicon.contentVersion === old.contentVersion
        )
          throw new IntegrityError("词表已变化，请重新打开后编辑");
        return {
          ...data,
          customLexicons: data.customLexicons.map((l) =>
            l.id === lexicon.id ? lexicon : l,
          ),
          lexiconHistory: mergeHistory(data.lexiconHistory, [old, lexicon]),
        };
      });
    },
    removeLexicon(id) {
      return mutate((data) => {
        const old = data.customLexicons.find((l) => l.id === id);
        if (!old) return data;
        return {
          ...data,
          customLexicons: data.customLexicons.filter((l) => l.id !== id),
          lexiconHistory: mergeHistory(data.lexiconHistory, [old]),
          preferences: {
            ...data.preferences,
            removedLexiconIds: [
              ...new Set([...data.preferences.removedLexiconIds, id]),
            ],
            selectedBookId:
              data.preferences.selectedBookId === id
                ? null
                : data.preferences.selectedBookId,
          },
        };
      });
    },
    mergeBackup(value) {
      const backup = validateBackup(value);
      return mutate((data) => applyBackupMerge(data, backup));
    },
    mergeSnapshot(snapshot) {
      const backup: Backup = {
        format: "wordsslash-backup",
        schemaVersion: 2,
        exportedAt: new Date().toISOString(),
        data: validateSnapshot(snapshot),
      };
      return mutate((data) => applyBackupMerge(data, backup));
    },
    async clear() {
      await mutate(() => emptySnapshot(), undefined, "clear");
    },
  };
}
