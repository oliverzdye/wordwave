import { z } from "zod";
import type { CoachSession } from "../learning/coach";
import { equal, IntegrityError } from "./types";

const id = z.string().min(1).max(180);
const help = z.enum(["none", "meaning", "syllables", "answer"]);
export const coachSessionSchema = z
  .object({
    id,
    lexiconId: id,
    contentVersion: id,
    unitId: id,
    createdAt: z.iso.datetime(),
    revision: z.number().int().nonnegative(),
    queue: z.array(id).min(1),
    testQueue: z.array(id).min(1),
    learnIndex: z.number().int().nonnegative(),
    testIndex: z.number().int().nonnegative(),
    phase: z.enum([
      "listen",
      "cloze",
      "recall",
      "dictation",
      "feedback",
      "finished",
    ]),
    draft: z.string().max(300),
    heard: z.boolean(),
    help,
    slowPlays: z.number().int().nonnegative().optional(),
    answers: z.array(
      z
        .object({
          entryId: id,
          answer: z.string().min(1).max(300),
          outcome: z.enum(["independent", "assisted", "incorrect"]),
          help,
          slowPlays: z.number().int().nonnegative().optional(),
          answeredAt: z.iso.datetime(),
          localDate: z.iso.date(),
        })
        .strict()
        .transform(({ slowPlays: _legacy, ...answer }) => answer),
    ),
    reinforced: z.array(id),
    retrying: z.boolean(),
  })
  .strict()
  .transform(({ slowPlays: _legacy, ...session }) => session)
  .superRefine((s, ctx) => {
    const training = ["listen", "cloze", "recall"].includes(s.phase);
    if (
      new Set(s.queue).size !== s.queue.length ||
      s.testQueue.length !== s.queue.length ||
      new Set(s.testQueue).size !== s.testQueue.length ||
      s.testQueue.some((id) => !s.queue.includes(id)) ||
      s.learnIndex > s.queue.length ||
      s.testIndex > s.queue.length ||
      (training
        ? s.learnIndex >= s.queue.length ||
          s.testIndex !== 0 ||
          s.answers.length !== 0
        : s.learnIndex !== s.queue.length ||
          s.answers.length !==
            s.testIndex + (s.phase === "feedback" ? 1 : 0)) ||
      (s.phase === "finished") !== (s.testIndex === s.queue.length) ||
      s.answers.some(
        (a, i) =>
          a.entryId !== s.testQueue[i] ||
          (a.outcome === "independent" && a.help !== "none"),
      ) ||
      new Set(s.reinforced).size !== s.reinforced.length ||
      s.reinforced.some((id) => !s.answers.some((a) => a.entryId === id))
    )
      ctx.addIssue({ code: "custom", message: "听写练习进度不完整" });
  });

function progress(s: CoachSession) {
  const phase = [
    "listen",
    "cloze",
    "recall",
    "dictation",
    "feedback",
    "finished",
  ].indexOf(s.phase);
  return (
    s.learnIndex * 1000 + s.testIndex * 100 + s.answers.length * 10 + phase
  );
}
export function mergeCoachSessions(
  current: CoachSession[],
  incoming: CoachSession[],
  mode: "backup" | "save" = "backup",
): CoachSession[] {
  const map = new Map(current.map((s) => [s.id, s]));
  for (const s of incoming) {
    const old = map.get(s.id);
    if (!old) {
      map.set(s.id, s);
      continue;
    }
    const [shorter, longer] =
      old.answers.length <= s.answers.length ? [old, s] : [s, old];
    if (
      old.lexiconId !== s.lexiconId ||
      old.contentVersion !== s.contentVersion ||
      old.unitId !== s.unitId ||
      old.createdAt !== s.createdAt ||
      !equal(old.queue, s.queue) ||
      !equal(old.testQueue, s.testQueue) ||
      shorter.answers.some((a, i) => !equal(a, longer.answers[i])) ||
      (old.revision === s.revision && !equal(old, s))
    )
      throw new IntegrityError("听写进度发生冲突，请先分别备份后再核对。");
    if (mode === "save") {
      if (
        !equal(old, s) &&
        (s.revision !== old.revision + 1 ||
          s.learnIndex < old.learnIndex ||
          s.testIndex < old.testIndex ||
          s.answers.length < old.answers.length ||
          old.reinforced.some((id) => !s.reinforced.includes(id)))
      )
        throw new IntegrityError("听写已在另一页面更新，请重新进入后继续。");
      // Looking back at training is explicit navigation; backups still keep the furthest step.
      map.set(s.id, s);
      continue;
    }
    const score = progress(s) - progress(old);
    const winner =
      score > 0 ? s : score < 0 ? old : old.revision >= s.revision ? old : s;
    const merged = {
      ...winner,
      reinforced: [...new Set([...old.reinforced, ...s.reinforced])].sort(),
    };
    if (score === 0 && old.phase === "dictation") {
      const levels = ["none", "meaning", "syllables", "answer"] as const;
      merged.help =
        levels[Math.max(levels.indexOf(old.help), levels.indexOf(s.help))];
      merged.heard = old.heard || s.heard;
    }
    if (
      winner.revision < Math.max(old.revision, s.revision) ||
      !equal(merged, winner)
    )
      merged.revision = Math.max(old.revision, s.revision) + 1;
    map.set(s.id, merged);
  }
  return [...map.values()];
}
