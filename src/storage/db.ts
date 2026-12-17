import { openDB, type IDBPDatabase, type IDBPTransaction } from "idb";
import { emptySnapshot, equal, type Snapshot } from "./types";
import { UserMessageError } from "../app/messages";
export class DatabaseBlockedError extends UserMessageError {}
export const stores = [
  "attempts",
  "sessions",
  "lexicons",
  "settings",
  "plans",
  "history",
  "rewards",
  "coach",
];
export async function openDatabase(name: string): Promise<IDBPDatabase> {
  // Version 4 adds independent listening sessions; previous stores/records remain intact.
  return new Promise((resolve, reject) => {
    let blocked = false;
    let connection: IDBPDatabase | undefined;
    openDB(name, 4, {
      upgrade(db) {
        for (const name of stores)
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      },
      blocked() {
        blocked = true;
        reject(
          new DatabaseBlockedError(
            "请关闭其他标签页，再点“重新打开”。学习记录会保留。",
          ),
        );
      },
      blocking() {
        connection?.close();
      },
    }).then((db) => {
      connection = db;
      if (blocked) db.close();
      else resolve(db);
    }, reject);
  });
}
export async function readTransaction(
  tx: IDBPTransaction<unknown, string[], "readonly" | "readwrite">,
): Promise<Snapshot> {
  const [
    attempts,
    sessions,
    customLexicons,
    preferences,
    plans,
    lexiconHistory,
    rewards,
    coachSessions,
    favorites,
  ] = await Promise.all([
    tx.objectStore("attempts").getAll(),
    tx.objectStore("sessions").getAll(),
    tx.objectStore("lexicons").getAll(),
    tx.objectStore("settings").get("preferences"),
    tx.objectStore("plans").getAll(),
    tx.objectStore("history").getAll(),
    tx.objectStore("rewards").get("state"),
    tx.objectStore("coach").getAll(),
    tx.objectStore("settings").get("favorites"),
  ]);
  return {
    attempts,
    sessions,
    customLexicons,
    preferences: preferences ?? emptySnapshot().preferences,
    plans,
    lexiconHistory,
    rewards: rewards ?? emptySnapshot().rewards,
    coachSessions,
    favorites: favorites ?? [],
  };
}
export async function writeTransaction(
  tx: IDBPTransaction<unknown, string[], "readwrite">,
  snapshot: Snapshot,
  previous: Snapshot,
) {
  for (const [name, values, old] of [
    ["attempts", snapshot.attempts, previous.attempts],
    ["sessions", snapshot.sessions, previous.sessions],
    ["lexicons", snapshot.customLexicons, previous.customLexicons],
    ["plans", snapshot.plans, previous.plans],
    ["history", snapshot.lexiconHistory, previous.lexiconHistory],
    ["coach", snapshot.coachSessions, previous.coachSessions],
  ] as const) {
    const key = (v: { id: string; contentVersion?: string }) =>
      name === "history" ? v.id + "@" + v.contentVersion : v.id;
    const before = new Map(old.map((v) => [key(v), v]));
    const present = new Set(values.map(key));
    const store = tx.objectStore(name);
    for (const id of before.keys())
      if (!present.has(id)) await store.delete(id);
    for (const value of values)
      if (!equal(before.get(key(value)), value))
        await store.put(value, key(value));
  }
  if (!equal(previous.preferences, snapshot.preferences))
    await tx.objectStore("settings").put(snapshot.preferences, "preferences");
  if (!equal(previous.favorites, snapshot.favorites))
    await tx.objectStore("settings").put(snapshot.favorites, "favorites");
  if (!equal(previous.rewards, snapshot.rewards))
    await tx.objectStore("rewards").put(snapshot.rewards, "state");
}
