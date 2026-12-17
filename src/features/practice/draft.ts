import type { Session } from "../../learning/types";
const key = (s: Session) => "wordtide-draft:" + s.id + ":" + s.index;
export function readDraft(session: Session) {
  try {
    const value = JSON.parse(sessionStorage.getItem(key(session)) ?? "null");
    if (
      value?.entryId === session.queue[session.index] &&
      typeof value.answer === "string" &&
      typeof value.retry === "string" &&
      value.answer.length <= 300 &&
      value.retry.length <= 300
    )
      return value as NonNullable<Session["draft"]>;
  } catch {
    /* storage may be unavailable */
  }
  return session.draft;
}
export function writeDraft(session: Session, answer: string, retry: string) {
  const draft = { entryId: session.queue[session.index], answer, retry };
  try {
    sessionStorage.setItem(key(session), JSON.stringify(draft));
  } catch {
    /* IndexedDB remains the durable copy */
  }
  return draft;
}
export function clearDraft(session: Session) {
  try {
    sessionStorage.removeItem(key(session));
    sessionStorage.removeItem(key(session) + ":revealed");
  } catch {
    /* optional tab cache */
  }
}
export function readAnswerReveal(session: Session): boolean {
  try {
    const saved = sessionStorage.getItem(key(session) + ":revealed");
    if (session.phase === "feedback" && saved !== null) return saved === "true";
  } catch { /* optional tab cache */ }
  return session.phase === "feedback";
}
export function writeAnswerReveal(session: Session, revealed: boolean) {
  try { sessionStorage.setItem(key(session) + ":revealed", String(revealed)); }
  catch { /* IndexedDB keeps the first attempt; tab cache only controls concealment. */ }
}
