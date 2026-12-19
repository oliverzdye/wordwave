import { openDatabase, readTransaction, stores } from "./db";
import {
  accountDatabaseName,
  guestDatabaseName,
  type Repository,
} from "./repository";
import { emptySnapshot, equal, type Snapshot } from "./types";
import { validateSnapshot } from "./backup";

const lastStudent = (parentId: number) => "wordtide:parent-student:" + parentId;

export function rememberStudent(parentId: number, studentId: number) {
  try {
    localStorage.setItem(lastStudent(parentId), String(studentId));
  } catch {
    // The account still works when preferences cannot be persisted.
  }
}

export function restoredStudent(parentId: number, students: { id: number }[]) {
  if (!students.length) return null;
  try {
    const saved = Number(
      localStorage.getItem(lastStudent(parentId)) ??
        localStorage.getItem("wordtide:parent-student"),
    );
    if (students.some(({ id }) => id === saved)) return saved;
  } catch {
    // Only accept a selection from the authenticated parent's roster.
  }
  return students[0].id;
}

export function learnerKey(parentId: number, studentId: number | null) {
  return `parent-${parentId}-student-${studentId ?? "none"}`;
}

// An older parent database can contain several pupils' courses. Partition all
// references together so a draft, answer or mixed review cannot cross profiles.
export function learnerSnapshot(
  data: Snapshot,
  parentId: number,
  studentId: number | null,
  includeShared: boolean,
): Snapshot {
  const belongs = (id: string) => {
    if (id.startsWith("custom:lms-"))
      return id.startsWith(`custom:lms-${parentId}-${studentId}-`);
    if (id.startsWith("custom:parent-wordcamp-"))
      return id.split(":")[1] === "parent-wordcamp-" + studentId;
    return includeShared;
  };
  const sessions = data.sessions.filter((s) => belongs(s.lexiconId));
  const ids = new Set(sessions.map((s) => s.id));
  const plans = data.plans
    .map((p) => ({ ...p, roundIds: p.roundIds.filter((id) => ids.has(id)) }))
    .filter((p) => p.roundIds.length);
  const planIds = new Set(plans.map((p) => p.id));
  for (const p of plans)
    if (p.parentPlanId && !planIds.has(p.parentPlanId)) delete p.parentPlanId;
  const prefs = data.preferences;
  const selected = prefs.selectedBookId && belongs(prefs.selectedBookId);
  const initial = emptySnapshot();
  return {
    sessions,
    plans,
    coachSessions: data.coachSessions.filter((s) => belongs(s.lexiconId)),
    attempts: data.attempts.filter((a) => ids.has(a.sessionId)),
    customLexicons: data.customLexicons.filter((l) => belongs(l.id)),
    lexiconHistory: data.lexiconHistory.filter((l) => belongs(l.id)),
    favorites: data.favorites.filter(belongs),
    rewards: includeShared ? data.rewards : initial.rewards,
    preferences: {
      ...(includeShared ? prefs : initial.preferences),
      selectedBookId: selected ? prefs.selectedBookId : null,
      selectedUnitId: selected ? prefs.selectedUnitId : null,
      activeSessionId:
        prefs.activeSessionId && ids.has(prefs.activeSessionId)
          ? prefs.activeSessionId
          : null,
      activePlanId:
        prefs.activePlanId && planIds.has(prefs.activePlanId)
          ? prefs.activePlanId
          : null,
      pendingRoundIds: prefs.pendingRoundIds.filter((id) => ids.has(id)),
      archivedLexiconIds: prefs.archivedLexiconIds.filter(belongs),
      removedLexiconIds: prefs.removedLexiconIds.filter(belongs),
    },
  };
}

// Claim the guest copy once across all parent accounts on this device.
// Retrying a failed migration for the same learner is safe.
async function firstGuestCopy(key: string) {
  const guest = await openDatabase(guestDatabaseName());
  try {
    const tx = guest.transaction(stores, "readwrite");
    const settings = tx.objectStore("settings");
    const owner = await settings.get("parent-import-owner");
    let copy: Snapshot | undefined;
    if (owner === undefined || owner === key) {
      copy = validateSnapshot(await readTransaction(tx));
      if (owner === undefined && !equal(copy, emptySnapshot()))
        await settings.put(key, "parent-import-owner");
    }
    await tx.done;
    return copy;
  } finally {
    guest.close();
  }
}

// Never delete or repurpose the old database. Pin unlabelled records to the
// previously selected learner once, even when several tabs start concurrently.
export async function seedLearner(
  repo: Repository,
  parentId: number,
  studentId: number | null,
) {
  if (!repo.durable) return;
  const target = await openDatabase(
    accountDatabaseName(learnerKey(parentId, studentId)),
  );
  try {
    if (await target.get("settings", "guest-migrated")) return;
  } finally {
    target.close();
  }
  const old = await openDatabase(accountDatabaseName("parent-" + parentId));
  let shared: boolean, legacy: Snapshot, migrated: boolean;
  try {
    const tx = old.transaction(stores, "readwrite");
    const settings = tx.objectStore("settings");
    const owner = await settings.get("legacy-owner");
    if (owner === undefined) await settings.put(studentId, "legacy-owner");
    shared = owner === undefined || owner === studentId;
    migrated = !!(await settings.get("guest-migrated"));
    legacy = validateSnapshot(await readTransaction(tx));
    await tx.done;
  } finally {
    old.close();
  }
  let source = learnerSnapshot(legacy, parentId, studentId, shared);
  if (shared && !migrated && equal(legacy, emptySnapshot())) {
    const copy = await firstGuestCopy(learnerKey(parentId, studentId));
    if (copy) source = learnerSnapshot(copy, parentId, studentId, true);
  }
  await repo.migrateGuest(source);
}
