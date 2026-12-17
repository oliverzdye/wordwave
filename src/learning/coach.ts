import type { Entry, Lexicon } from "../content/types";
import { getPronunciation } from "../content/pronunciation";
import { gradeAnswer } from "./answer";
import { localDate } from "./review";
import { UserMessageError } from "../app/messages";

export type CoachPhase =
  "listen" | "cloze" | "recall" | "dictation" | "feedback" | "finished";
export type CoachHelp = "none" | "meaning" | "syllables" | "answer";
export interface CoachAnswer {
  entryId: string;
  answer: string;
  outcome: "independent" | "assisted" | "incorrect";
  help: CoachHelp;
  answeredAt: string;
  localDate: string;
}
export interface CoachSession {
  id: string;
  lexiconId: string;
  contentVersion: string;
  unitId: string;
  createdAt: string;
  revision: number;
  queue: string[];
  testQueue: string[];
  learnIndex: number;
  testIndex: number;
  phase: CoachPhase;
  draft: string;
  heard: boolean;
  help: CoachHelp;
  answers: CoachAnswer[];
  reinforced: string[];
  retrying: boolean;
}
export type CoachEvent =
  | { type: "draft"; value: string }
  | { type: "played" }
  | { type: "hint"; kind: Exclude<CoachHelp, "none"> }
  | { type: "answer"; value: string; date?: string }
  | { type: "retry"; value: string }
  | { type: "look" }
  | { type: "hide" | "show" }
  | { type: "next" };

export function coachEligible(entries: Entry[]) {
  return entries.filter((entry) => entry.kind === "word");
}
export function createCoachSession(
  lexicon: Lexicon,
  entries: Entry[],
): CoachSession {
  const chosen = entries;
  if (
    !chosen.length ||
    coachEligible(chosen).length !== chosen.length ||
    chosen.some(
      (e) =>
        e.unitId !== chosen[0].unitId ||
        !lexicon.entries.some((x) => x.id === e.id),
    )
  )
    throw new UserMessageError("请在同一个单元中选择已准备好听读的单词。");
  const queue = chosen.map((e) => e.id);
  const testQueue = [...queue];
  for (let i = testQueue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [testQueue[i], testQueue[j]] = [testQueue[j], testQueue[i]];
  }
  return {
    id: crypto.randomUUID(),
    lexiconId: lexicon.id,
    contentVersion: lexicon.contentVersion,
    unitId: chosen[0].unitId,
    createdAt: new Date().toISOString(),
    revision: 0,
    queue,
    testQueue,
    learnIndex: 0,
    testIndex: 0,
    phase: "listen",
    draft: "",
    heard: false,
    help: "none",
    answers: [],
    reinforced: [],
    retrying: false,
  };
}
export function coachEntryId(s: CoachSession) {
  return ["listen", "cloze", "recall"].includes(s.phase)
    ? s.queue[s.learnIndex]
    : s.testQueue[s.testIndex];
}
export function reduceCoachSession(
  s: CoachSession,
  event: CoachEvent,
  lexicon: Lexicon,
): CoachSession {
  if (s.phase === "finished")
    throw new UserMessageError("这一轮已经完成，请开始新一轮。");
  const entry = lexicon.entries.find((e) => e.id === coachEntryId(s));
  if (
    !entry ||
    lexicon.id !== s.lexiconId ||
    lexicon.contentVersion !== s.contentVersion
  )
    throw new UserMessageError("请重新打开这本教材后继续。");
  const training = ["listen", "cloze", "recall"].includes(s.phase);
  const next = { ...s, revision: s.revision + 1 };
  switch (event.type) {
    case "draft":
      if (event.value.length > 300)
        throw new UserMessageError("输入太长，请检查单词。");
      return { ...next, draft: event.value };
    case "played":
      return {
        ...next,
        heard: true,
      };
    case "hint": {
      if (s.phase !== "dictation")
        throw new UserMessageError("请在听写时使用提示。");
      const levels: CoachHelp[] = ["none", "meaning", "syllables", "answer"];
      return {
        ...next,
        help: levels[
          Math.max(levels.indexOf(s.help), levels.indexOf(event.kind))
        ],
      };
    }
    case "look":
      if (!training) throw new UserMessageError("请使用听写提示查看答案。");
      return { ...next, phase: "listen", heard: false, draft: "" };
    case "hide":
    case "show":
      if (s.phase !== "feedback")
        throw new UserMessageError("请先完成本题听写。");
      return { ...next, retrying: event.type === "hide", draft: "" };
    case "answer": {
      const value = event.value.trim();
      if (!value) throw new UserMessageError("先试着拼一拼吧。");
      if (value.length > 300)
        throw new UserMessageError("输入太长，请检查单词。");
      if (s.phase === "cloze") {
        const target = getPronunciation(entry.english)!.syllables.at(-1)!;
        if (value.toLowerCase() !== target.toLowerCase())
          throw new UserMessageError("还差一点。可以再听一次，或回去看一看。");
        return { ...next, phase: "recall", draft: "" };
      }
      const correct =
        gradeAnswer({ ...entry, acceptedAnswers: [] }, value) === "correct";
      if (s.phase === "recall") {
        if (!correct)
          throw new UserMessageError("还差一点。可以再听一次，或回去看一看。");
        const learnIndex = s.learnIndex + 1;
        return {
          ...next,
          learnIndex,
          phase: learnIndex < s.queue.length ? "listen" : "dictation",
          draft: "",
          heard: false,
        };
      }
      if (s.phase !== "dictation")
        throw new UserMessageError("先完成当前步骤吧。");
      if (!s.heard) throw new UserMessageError("先听一遍单词，再试着写出来。");
      const answer: CoachAnswer = {
        entryId: entry.id,
        answer: value,
        outcome: correct
          ? s.help === "none"
            ? "independent"
            : "assisted"
          : "incorrect",
        help: s.help,
        answeredAt: new Date().toISOString(),
        localDate: event.date ?? localDate(),
      };
      return {
        ...next,
        phase: "feedback",
        draft: "",
        answers: [...s.answers, answer],
      };
    }
    case "retry":
      if (s.phase !== "feedback" || !s.retrying)
        throw new UserMessageError("先收起答案，再试着拼一拼。");
      if (
        gradeAnswer({ ...entry, acceptedAnswers: [] }, event.value) !==
        "correct"
      )
        throw new UserMessageError("还差一点，可以展开答案再听、再记一次。");
      return {
        ...next,
        draft: "",
        reinforced: [...new Set([...s.reinforced, entry.id])],
      };
    case "next":
      if (s.phase === "listen") {
        if (!s.heard)
          throw new UserMessageError("先听一遍单词，再跟着读一读。");
        return {
          ...next,
          phase: getPronunciation(entry.english) ? "cloze" : "recall",
          draft: "",
        };
      }
      if (s.phase === "feedback") {
        const testIndex = s.testIndex + 1;
        return {
          ...next,
          testIndex,
          phase: testIndex === s.testQueue.length ? "finished" : "dictation",
          draft: "",
          help: "none",
          heard: false,
        };
      }
      throw new UserMessageError("先完成当前步骤吧。");
  }
}

export interface CoachReviewState {
  stage: number;
  dueDate: string;
  lastAdvancedDate: string | null;
  lastOutcome: CoachAnswer["outcome"];
}
export function coachReview(
  sessions: CoachSession[],
  lexiconId: string,
): Record<string, CoachReviewState> {
  const result: Record<string, CoachReviewState> = {};
  const events = sessions
    .filter((s) => s.lexiconId === lexiconId)
    .flatMap((s) => s.answers)
    .sort((a, b) => a.answeredAt.localeCompare(b.answeredAt));
  for (const a of events) {
    const old = result[a.entryId];
    const independent = a.outcome === "independent";
    const advance =
      independent &&
      (!old?.lastAdvancedDate || old.lastAdvancedDate < a.localDate) &&
      (!old?.dueDate || a.localDate >= old.dueDate);
    const stage = independent
      ? Math.min(5, (old?.stage ?? 0) + (advance ? 1 : 0))
      : 0;
    const date = new Date(a.localDate + "T12:00:00");
    date.setDate(date.getDate() + [1, 1, 3, 7, 14, 30][stage]);
    const dueDate = localDate(date);
    result[a.entryId] = {
      stage,
      dueDate: old && independent && !advance ? old.dueDate : dueDate,
      lastAdvancedDate: advance ? a.localDate : (old?.lastAdvancedDate ?? null),
      lastOutcome: a.outcome,
    };
  }
  return result;
}
