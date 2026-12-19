import type { Book, Entry, Lexicon } from "../content/types";
import type { LearningPlan, Session } from "./types";
import type { Snapshot } from "../storage/types";
import { createSession } from "./session";
import { isPracticeAnswer, localDate, projectReview, isDue } from "./review";
export type WordGroup = { lexicon: Lexicon; entries: Entry[] };
export type PlanOptions = {
  kind: LearningPlan["kind"];
  title: string;
  parentPlanId?: string;
  automatic?: boolean;
};
const kinds: Entry["kind"][] = ["word", "phrase", "properNoun", "play"];
export function createPlan(
  groups: WordGroup[],
  preferences: Snapshot["preferences"],
  options: PlanOptions,
) {
  const sessions = groups.flatMap(({ lexicon, entries }) =>
    createSession(entries, {
      shuffle: options.kind === "course" && preferences.shuffle,
      kinds: options.kind === "course" ? preferences.includeKinds : kinds,
    }).map((s) => ({
      ...s,
      lexiconId: lexicon.id,
      contentVersion: lexicon.contentVersion,
      mode:
        options.kind === "remedial"
          ? ("reinforcement" as const)
          : ("practice" as const),
    })),
  );
  const plan: LearningPlan = {
    id: crypto.randomUUID(),
    ...options,
    createdDate: localDate(),
    roundIds: sessions.map((s) => s.id),
  };
  return { plan, sessions };
}
export function planSessions(data: Snapshot, plan: LearningPlan) {
  return plan.roundIds.flatMap(
    (id) => data.sessions.find((s) => s.id === id) ?? [],
  );
}
export function sessionVisible(data: Snapshot, session: Session) {
  return (
    !data.preferences.archivedLexiconIds.includes(session.lexiconId) &&
    !data.preferences.removedLexiconIds.includes(session.lexiconId)
  );
}
export function resumeTarget(
  data: Snapshot,
  matches: (session: Session) => boolean = () => true,
): { plan?: LearningPlan; session: Session } | undefined {
  const available = (s: Session) =>
    s.phase !== "finished" && sessionVisible(data, s);
  const active = data.plans.find((p) => p.id === data.preferences.activePlanId);
  const visited = new Set<string>();
  function search(
    p: LearningPlan | undefined,
  ): { plan: LearningPlan; session: Session } | undefined {
    if (!p || visited.has(p.id)) return;
    visited.add(p.id);
    const session = planSessions(data, p).find(available);
    return session && matches(session)
      ? { plan: p, session }
      : search(data.plans.find((x) => x.id === p.parentPlanId));
  }
  const current = search(active);
  if (current) return current;
  for (const p of [...data.plans].reverse()) {
    const result = search(p);
    if (result) return result;
  }
  for (const id of [
    data.preferences.activeSessionId,
    ...data.preferences.pendingRoundIds,
  ]) {
    const session = data.sessions.find((s) => s.id === id && available(s) && matches(s));
    if (session) return { session };
  }
}
/**
 * resumeTarget 的教材感知版：只返回 lexiconId 匹配当前选中教材/书籍的未完成 session。
 * 如果用户已经切换到新教材，旧教材的未完成 session 不再劫持 TodayPage 和 startDaily。
 */
export function resumeTargetForBook(
  data: Snapshot,
  lexicons: Lexicon[],
  selectedBookId?: string | null,
): { plan?: LearningPlan; session: Session } | undefined {
  if (!selectedBookId) return resumeTarget(data);
  const selected = lexicons.find(
    (l) => l.id === selectedBookId || l.book?.id === selectedBookId,
  );
  if (!selected) return undefined;
  const unitId = data.preferences.selectedUnitId;
  const unitEntries = unitId && selected.units.some((unit) => unit.id === unitId)
    ? new Set(selected.entries.filter((entry) => entry.unitId === unitId).map((entry) => entry.id))
    : null;
  // Search all plans, not just the most recently opened book. A mixed review
  // stays intact when it contains words from the selected unit.
  return resumeTarget(data, (session) =>
    session.lexiconId === selected.id &&
    (!unitEntries || session.queue.some((id) => unitEntries.has(id))),
  );
}
/** Resume learned editions locally only when they match the current catalogue. */
export function resolveLearningLexicons(
  data: Snapshot,
  loaded: Lexicon[],
  books: Book[],
): Lexicon[] {
  const resolved = new Map(loaded.map((l) => [l.id, l]));
  for (const l of data.lexiconHistory) {
    if (
      l.origin !== "custom" &&
      !resolved.has(l.id) &&
      books.some(
        (b) =>
          b.id === l.book?.id &&
          b.readiness === "verified" &&
          b.contentVersion === l.contentVersion,
      )
    )
      resolved.set(l.id, l);
  }
  return [...resolved.values()];
}
export function visibleLexicons(data: Snapshot, lexicons: Lexicon[]) {
  return lexicons.filter(
    (l) =>
      !data.preferences.archivedLexiconIds.includes(l.id) &&
      !data.preferences.removedLexiconIds.includes(l.id),
  );
}
export function currentAttempts(data: Snapshot, lexicons: Lexicon[]) {
  const entries = new Map(
    lexicons.flatMap((l) =>
      l.entries.map((e) => [e.id, { lexicon: l, entry: e }] as const),
    ),
  );
  return data.attempts.filter((a) => {
    const current = entries.get(a.entryId);
    if (!current) return false;
    if (a.contentVersion === current.lexicon.contentVersion) return true;
    const old = data.lexiconHistory
      .find(
        (l) => l.id === a.lexiconId && l.contentVersion === a.contentVersion,
      )
      ?.entries.find((e) => e.id === a.entryId);
    return (
      !old ||
      (old.english === current.entry.english &&
        old.chinese === current.entry.chinese)
    );
  });
}
export function groupWords(
  rows: { lexicon: Lexicon; entry: Entry }[],
): WordGroup[] {
  const groups: WordGroup[] = [];
  for (const { lexicon, entry } of rows) {
    const last = groups.at(-1);
    if (last?.lexicon.id === lexicon.id) last.entries.push(entry);
    else groups.push({ lexicon, entries: [entry] });
  }
  return groups;
}
export function dailySelection(
  data: Snapshot,
  lexicons: Lexicon[],
  today = localDate(),
) {
  const visible = visibleLexicons(data, lexicons);
  const attempts = currentAttempts(data, visible);
  const states = projectReview(attempts);
  const done = new Set(
    data.attempts.filter((a) => a.localDate === today && isPracticeAnswer(a)).map((a) => a.entryId),
  );
  const allStates = projectReview(data.attempts);
  const selected = visible.find(
    (l) =>
      l.id === data.preferences.selectedBookId ||
      l.book?.id === data.preferences.selectedBookId,
  );
  const hasSelection = !!data.preferences.selectedBookId;
  // 每日练习只围绕当前选中的教材：其他教材的到期词留给“复习本”，
  // 否则切换年级后第一张卡仍是旧年级的词。
  const scope = selected ? [selected] : hasSelection ? [] : visible;
  const belongsToSelection = (lexiconId: string) => {
    if (!hasSelection) return true;
    if (selected && lexiconId === selected.id) return true;
    const historic = data.lexiconHistory.find((l) => l.id === lexiconId);
    // 不知道这条记录属于哪本教材时，保守地维持旧行为（提示复习词表未就绪）。
    if (!historic) return true;
    return (
      lexiconId === data.preferences.selectedBookId ||
      (!!selected?.book?.id && historic.book?.id === selected.book?.id)
    );
  };
  const unavailableIds = new Set(
    data.attempts
      .filter(
        (a) =>
          !done.has(a.entryId) &&
          isDue(allStates[a.entryId], today) &&
          !data.preferences.archivedLexiconIds.includes(a.lexiconId) &&
          !data.preferences.removedLexiconIds.includes(a.lexiconId) &&
          !visible.some((l) => l.id === a.lexiconId) &&
          belongsToSelection(a.lexiconId),
      )
      .map((a) => a.entryId),
  );
  const dueAll = scope
    .flatMap((lexicon) =>
      lexicon.entries
        .filter(
          (e) => states[e.id] && isDue(states[e.id], today) && !done.has(e.id),
        )
        .map((entry) => ({ lexicon, entry })),
    )
    .sort((a, b) =>
      states[a.entry.id].dueDate!.localeCompare(states[b.entry.id].dueDate!),
    );
  const freshAll =
    selected?.entries
      .filter(
        (e) =>
          e.unitId === data.preferences.selectedUnitId &&
          data.preferences.includeKinds.includes(e.kind) &&
          !states[e.id] &&
          !done.has(e.id),
      )
      .map((entry) => ({ lexicon: selected, entry })) ?? [];
  if (data.preferences.shuffle)
    for (let i = freshAll.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [freshAll[i], freshAll[j]] = [freshAll[j], freshAll[i]];
    }
  // 单日总量上限：到期词优先，新词补足到每日目标。逾期较多时分批安排，
  // 让孩子能结束当天任务，而不是面对不断增长的待办。
  const goal = Math.max(1, data.preferences.dailyGoal || 10);
  const remaining = Math.max(0, goal - done.size);
  const due = dueAll.slice(0, remaining);
  const fresh = freshAll.slice(0, Math.max(0, remaining - due.length));
  return {
    groups: unavailableIds.size ? [] : groupWords([...due, ...fresh]),
    unavailableReviewCount: unavailableIds.size,
    dueCount: due.length,
    newCount: fresh.length,
    dueTotal: dueAll.length,
    newTotal: freshAll.length,
    goal,
    goalMet: done.size >= goal,
    doneCount: done.size,
    selected,
  };
}

/** Practice unseen words in the selected unit; repeat only after all are seen. */
export function extraPracticeGroups(
  data: Snapshot,
  lexicons: Lexicon[],
): WordGroup[] {
  const visible = visibleLexicons(data, lexicons);
  const selected = visible.find(
    (l) =>
      l.id === data.preferences.selectedBookId ||
      l.book?.id === data.preferences.selectedBookId,
  );
  if (!selected || !data.preferences.selectedUnitId) return [];
  const eligible = selected.entries.filter(
    (entry) =>
      entry.unitId === data.preferences.selectedUnitId &&
      data.preferences.includeKinds.includes(entry.kind),
  );
  const practiced = new Set(
    currentAttempts(data, [selected]).map((attempt) => attempt.entryId),
  );
  const unseen = eligible.filter((entry) => !practiced.has(entry.id));
  const entries = unseen.length ? unseen : eligible;
  if (data.preferences.shuffle)
    for (let i = entries.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [entries[i], entries[j]] = [entries[j], entries[i]];
    }
  return entries.length ? [{ lexicon: selected, entries }] : [];
}

export function remedialGroups(
  data: Snapshot,
  lexicons: Lexicon[],
  plan: LearningPlan,
  session?: Session,
): WordGroup[] {
  if (plan.kind === "remedial") return [];
  const sessions = session ? [session] : planSessions(data, plan);
  const seen = new Set<string>();
  return sessions.flatMap((s) => {
    if (!sessionVisible(data, s)) return [];
    const lexicon = [...data.lexiconHistory, ...lexicons].find(
      (l) => l.id === s.lexiconId && l.contentVersion === s.contentVersion,
    );
    if (!lexicon) return [];
    const ids = new Set(
      s.answers
        .filter((a) => a.outcome !== "independent")
        .map((a) => a.entryId),
    );
    const entries = lexicon.entries.filter(
      (e) => ids.has(e.id) && !seen.has(e.id),
    );
    entries.forEach((e) => seen.add(e.id));
    return entries.length ? [{ lexicon, entries }] : [];
  });
}
