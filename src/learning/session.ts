import type { Entry } from "../content/types";
import type { Session, Attempt } from "./types";
export function createSession(
  entries: Entry[],
  options: { shuffle: boolean; kinds: Entry["kind"][] },
  rng = Math.random,
): Session[] {
  const queue = [
    ...new Set(
      entries.filter((e) => options.kinds.includes(e.kind)).map((e) => e.id),
    ),
  ];
  if (options.shuffle)
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
  if (!queue.length) return [];
  return [
    {
      id: crypto.randomUUID(),
      lexiconId: "",
      contentVersion: "",
      queue,
      index: 0,
      answers: [],
      assisted: false,
      phase: "answering",
    },
  ];
}
export function reduceSession(
  session: Session,
  action:
    { type: "hint" } | { type: "submit"; attempt: Attempt } | { type: "next" },
): Session {
  if (action.type === "hint")
    return session.phase === "answering"
      ? { ...session, assisted: true }
      : session;
  if (action.type === "submit") {
    const a = action.attempt;
    if (
      session.phase !== "answering" ||
      !a.answer.trim() ||
      a.entryId !== session.queue[session.index] ||
      a.sessionId !== session.id ||
      session.answers.some((x) => x.entryId === a.entryId)
    )
      return session;
    return {
      ...session,
      phase: "feedback",
      answers: [
        ...session.answers,
        {
          ...a,
          outcome:
            session.assisted && a.outcome === "independent"
              ? "assisted"
              : a.outcome,
        },
      ],
    };
  }
  if (session.phase !== "feedback") return session;
  return {
    ...session,
    index: session.index + 1,
    assisted: false,
    draft: undefined,
    phase:
      session.index + 1 === session.queue.length ? "finished" : "answering",
  };
}
