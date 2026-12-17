export interface Attempt {
  id: string;
  sessionId: string;
  entryId: string;
  lexiconId: string;
  contentVersion: string;
  answeredAt: string;
  /** Monotonic local ordering survives a device wall-clock rollback. */
  recordedOrder?: number;
  localDate: string;
  outcome: "independent" | "incorrect" | "assisted";
  answer: string;
  correctness?: "correct" | "incorrect" | "unanswered";
  help?: "none" | "initial" | "answer";
  targetMatched?: boolean;
}
export interface Session {
  id: string;
  lexiconId: string;
  contentVersion: string;
  queue: string[];
  index: number;
  answers: Attempt[];
  assisted: boolean;
  phase: "answering" | "feedback" | "finished";
  draft?: { entryId: string; answer: string; retry: string };
  reinforced?: string[];
  mode?: "practice" | "reinforcement";
}
export interface LearningPlan {
  id: string;
  title: string;
  kind: "course" | "daily" | "review" | "remedial";
  createdDate: string;
  roundIds: string[];
  parentPlanId?: string;
  automatic?: boolean;
}
export interface ReviewState {
  entryId: string;
  stage: 0 | 1 | 2 | 3 | 4 | 5;
  dueDate: string | null;
  lastAdvancedDate: string | null;
  mistakes: number;
  mastered: boolean;
}
/**
 * Persisted reward state. Only keeps facts that cannot be re-derived from
 * attempts/sessions: which days the user met their (then-current) daily goal.
 * Streak, XP, combo, and badges all derive from this + attempts.
 */
export interface RewardState {
  goalMetDates: string[];
}
