import type { Entry, Lexicon } from "../content/types";
import type { Attempt, LearningPlan, RewardState, Session } from "../learning/types";
import type { CoachSession } from "../learning/coach";
export interface Snapshot {
  coachSessions: CoachSession[];
  attempts: Attempt[];
  sessions: Session[];
  customLexicons: Lexicon[];
  lexiconHistory: Lexicon[];
  plans: LearningPlan[];
  rewards: RewardState;
  /** 收藏的词条 ID（跨教材可见，按教材分组展示；随备份与云同步持久化）。 */
  favorites: string[];
  preferences: {
    selectedBookId: string | null;
    includeKinds: Entry["kind"][];
    shuffle: boolean;
    activeSessionId: string | null;
    pendingRoundIds: string[];
    activePlanId: string | null;
    selectedUnitId: string | null;
    selectedGrade: number;
    dailyGoal: number;
    archivedLexiconIds: string[];
    removedLexiconIds: string[];
    /** 复习本范围：仅当前教材，或全部教材。 */
    reviewScope: "current" | "all";
    /** 最近一次修改教材/单元/每日目标的时间，用于跨设备合并时判断新旧。 */
    selectionUpdatedAt: string | null;
  };
}
export interface Backup {
  format: "wordsslash-backup";
  schemaVersion: 1 | 2 | 3;
  exportedAt: string;
  data: Snapshot;
}
export const emptySnapshot = (): Snapshot => ({
  coachSessions: [],
  attempts: [],
  sessions: [],
  customLexicons: [],
  lexiconHistory: [],
  plans: [],
  rewards: { goalMetDates: [] },
  favorites: [],
  preferences: {
    selectedBookId: null,
    includeKinds: ["word"],
    shuffle: false,
    activeSessionId: null,
    pendingRoundIds: [],
    activePlanId: null,
    selectedUnitId: null,
    selectedGrade: 3,
    dailyGoal: 10,
    archivedLexiconIds: [],
    removedLexiconIds: [],
    reviewScope: "current",
    selectionUpdatedAt: null,
  },
});
export class IntegrityError extends Error {}
export function equal(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
