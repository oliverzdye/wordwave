import type { Attempt, RewardState, Session } from "./types";
import type { Snapshot } from "../storage/types";
import { addDays, isPracticeAnswer, localDate, projectReview } from "./review";

/**
 * XP rules (Duolingo-inspired, tuned for a 10-card round):
 *  - independent: +10
 *  - assisted (hint/reveal/second-try): +3
 *  - incorrect: +0
 *  - Combo bonus: same session, consecutive independents from the 3rd on
 *    each add +5, capped at combo=10 (+40 max bonus per card).
 */
const INDEPENDENT_XP = 10;
const ASSISTED_XP = 3;
const COMBO_THRESHOLD = 3;
const COMBO_BONUS_PER_STEP = 5;
const COMBO_MAX = 10;

export function xpForAttempt(outcome: Attempt["outcome"]): number {
  if (outcome === "independent") return INDEPENDENT_XP;
  if (outcome === "assisted") return ASSISTED_XP;
  return 0;
}

export function comboBonus(combo: number): number {
  if (combo < COMBO_THRESHOLD) return 0;
  const capped = Math.min(combo, COMBO_MAX);
  return (capped - (COMBO_THRESHOLD - 1)) * COMBO_BONUS_PER_STEP;
}

export interface ComboState {
  /** Trailing run of independents at the end of the answers (live combo). */
  current: number;
  /** Longest run of independents anywhere in the session. */
  max: number;
}

export function computeCombo(session: Session): ComboState {
  let max = 0;
  let run = 0;
  for (const a of session.answers) {
    if (a.outcome === "independent") {
      run++;
      if (run > max) max = run;
    } else {
      run = 0;
    }
  }
  let current = 0;
  for (let i = session.answers.length - 1; i >= 0; i--) {
    if (session.answers[i].outcome === "independent") current++;
    else break;
  }
  return { current, max };
}

/**
 * XP earned within a single session (base + combo bonus), for result-page
 * feedback right after finishing a round.
 */
export function computeSessionXp(session: Session): number {
  let xp = 0;
  let combo = 0;
  for (const a of session.answers) {
    xp += xpForAttempt(a.outcome);
    if (a.outcome === "independent") {
      combo++;
      xp += comboBonus(combo);
    } else combo = 0;
  }
  return xp;
}

/** Total XP across all attempts, with per-session combo bonuses. */
export function computeTotalXp(
  attempts: Attempt[],
  sessions: Session[],
): number {
  let xp = 0;
  for (const a of attempts) xp += xpForAttempt(a.outcome);
  for (const s of sessions) {
    let combo = 0;
    for (const a of s.answers) {
      if (a.outcome === "independent") {
        combo++;
        xp += comboBonus(combo);
      } else combo = 0;
    }
  }
  return xp;
}

export interface StreakState {
  /** Consecutive days ending today (0 if today not yet met). */
  current: number;
  /** Longest consecutive run ever recorded. */
  longest: number;
}

export function computeStreak(
  goalMetDates: string[],
  today: string,
): StreakState {
  const set = new Set(goalMetDates);
  const sorted = [...goalMetDates].sort();
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sorted) {
    run = prev && d === addDays(prev, 1) ? run + 1 : 1;
    if (run > longest) longest = run;
    prev = d;
  }
  let current = 0;
  let cursor = today;
  while (set.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }
  return { current, longest };
}

export interface Badge {
  id: string;
  name: string;
  description: string;
  level: GrowthLevelId;
  icon: BadgeIcon;
  unlocked: boolean;
  progress: { current: number; target: number };
}

export type GrowthLevelId = "seed" | "sprout" | "sapling" | "tree";
export type BadgeIcon =
  "spark" | "flame" | "target" | "shield" | "tree" | "crown";

export interface GrowthLevel {
  id: GrowthLevelId;
  name: string;
  minXp: number;
  nextXp: number | null;
  progress: number;
  color: string;
}

const GROWTH_LEVELS: Omit<GrowthLevel, "progress">[] = [
  {
    id: "seed",
    name: "种子",
    minXp: 0,
    nextXp: 100,
    color: "#8b6f4a",
  },
  {
    id: "sprout",
    name: "新芽",
    minXp: 100,
    nextXp: 300,
    color: "#5b8f48",
  },
  {
    id: "sapling",
    name: "小树",
    minXp: 300,
    nextXp: 700,
    color: "#2f7657",
  },
  {
    id: "tree",
    name: "大树",
    minXp: 700,
    nextXp: null,
    color: "#6b4e9b",
  },
];

export function growthLevelForXp(xp: number): GrowthLevel {
  const safeXp = Math.max(0, xp);
  const definition = [...GROWTH_LEVELS]
    .reverse()
    .find((level) => safeXp >= level.minXp)!;
  const progress =
    definition.nextXp === null
      ? 1
      : Math.min(
          1,
          (safeXp - definition.minXp) / (definition.nextXp - definition.minXp),
        );
  return { ...definition, progress };
}

const BADGE_DEFS: {
  id: string;
  name: string;
  description: string;
  target: number;
  level: GrowthLevelId;
  icon: BadgeIcon;
}[] = [
  {
    id: "first-perfect",
    name: "一次拼全对",
    description: "在一轮练习中，所有单词都自己拼对。",
    target: 1,
    level: "seed",
    icon: "spark",
  },
  {
    id: "streak-7",
    name: "坚持一周",
    description: "连续 7 天完成每日目标。",
    target: 7,
    level: "sprout",
    icon: "flame",
  },
  {
    id: "streak-30",
    name: "坚持一个月",
    description: "连续 30 天完成每日目标。",
    target: 30,
    level: "tree",
    icon: "crown",
  },
  {
    id: "goal-30",
    name: "累计 30 天达成",
    description: "累计完成 30 次每日目标。",
    target: 30,
    level: "sapling",
    icon: "target",
  },
  {
    id: "words-100",
    name: "拼对 100 个词",
    description: "累计 100 个不同单词首次自己拼对。",
    target: 100,
    level: "sprout",
    icon: "shield",
  },
  {
    id: "words-500",
    name: "拼对 500 个词",
    description: "累计 500 个不同单词首次自己拼对。",
    target: 500,
    level: "tree",
    icon: "tree",
  },
  {
    id: "combo-10",
    name: "十连击",
    description: "在一轮里连续 10 个独立拼对。",
    target: 10,
    level: "sprout",
    icon: "spark",
  },
  {
    id: "master-50",
    name: "记牢 50 个词",
    description: "50 个单词经过间隔复习被记牢。",
    target: 50,
    level: "sapling",
    icon: "tree",
  },
];

export function computeBadges(snapshot: Snapshot): Badge[] {
  const { attempts, sessions, rewards } = snapshot;
  const distinctIndependent = new Set(
    attempts.filter((a) => a.outcome === "independent").map((a) => a.entryId),
  ).size;
  const streak = computeStreak(rewards.goalMetDates, localDate());
  const maxCombo = sessions.reduce(
    (m, s) => Math.max(m, computeCombo(s).max),
    0,
  );
  const perfectSessions = sessions.filter(
    (s) =>
      s.answers.length > 0 &&
      s.answers.every((a) => a.outcome === "independent"),
  ).length;
  const reviewStates = Object.values(projectReview(attempts));
  const mastered = reviewStates.filter((s) => s.mastered).length;

  const progressFor = (id: string): { current: number; target: number } => {
    const def = BADGE_DEFS.find((b) => b.id === id)!;
    switch (id) {
      case "first-perfect":
        return { current: perfectSessions, target: def.target };
      case "streak-7":
      case "streak-30":
        return { current: streak.longest, target: def.target };
      case "goal-30":
        return { current: rewards.goalMetDates.length, target: def.target };
      case "words-100":
      case "words-500":
        return { current: distinctIndependent, target: def.target };
      case "combo-10":
        return { current: maxCombo, target: def.target };
      case "master-50":
        return { current: mastered, target: def.target };
      default:
        return { current: 0, target: def.target };
    }
  };

  return BADGE_DEFS.map((def) => {
    const progress = progressFor(def.id);
    return {
      id: def.id,
      name: def.name,
      description: def.description,
      level: def.level,
      icon: def.icon,
      unlocked: progress.current >= progress.target,
      progress,
    };
  });
}

export interface RewardSummary {
  xp: number;
  growth: GrowthLevel;
  streak: StreakState;
  goalMetToday: boolean;
  totalGoalMetDays: number;
  badges: Badge[];
}

export function summarizeRewards(
  snapshot: Snapshot,
  today: string = localDate(),
): RewardSummary {
  const xp = computeTotalXp(snapshot.attempts, snapshot.sessions);
  return {
    xp,
    growth: growthLevelForXp(xp),
    streak: computeStreak(snapshot.rewards.goalMetDates, today),
    goalMetToday: snapshot.rewards.goalMetDates.includes(today),
    totalGoalMetDays: snapshot.rewards.goalMetDates.length,
    badges: computeBadges(snapshot),
  };
}

/**
 * Update reward state after a new attempt was persisted. If today's distinct
 * answered entries reach the current dailyGoal for the first time, mark today
 * in goalMetDates. Streak and badges derive from goalMetDates elsewhere.
 */
export function updateRewardsAfterAttempt(
  data: Snapshot,
  today: string = localDate(),
): Snapshot {
  if (data.rewards.goalMetDates.includes(today)) return data;
  const todayDistinct = new Set(
    data.attempts.filter((a) => a.localDate === today && isPracticeAnswer(a)).map((a) => a.entryId),
  ).size;
  if (todayDistinct < data.preferences.dailyGoal) return data;
  const next: RewardState = {
    goalMetDates: [...data.rewards.goalMetDates, today].sort(),
  };
  return { ...data, rewards: next };
}

/** Merge reward state from two snapshots (used by backup import). */
export function mergeRewards(a: RewardState, b: RewardState): RewardState {
  return {
    goalMetDates: [...new Set([...a.goalMetDates, ...b.goalMetDates])].sort(),
  };
}
