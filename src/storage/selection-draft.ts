import { z } from "zod";
import type { Snapshot } from "./types";
import { dailyGoalSchema } from "./daily-goal";
const key = "wordtide-selection-draft";
const schema = z.object({
  selectedBookId: z.string().nullable().optional(),
  selectedUnitId: z.string().nullable().optional(),
  selectedGrade: z.number().int().min(3).max(6).optional(),
  dailyGoal: dailyGoalSchema.optional(),
  includeKinds: z
    .array(z.enum(["word", "phrase", "properNoun", "play"]))
    .optional(),
  shuffle: z.boolean().optional(),
  reviewScope: z.enum(["current", "all"]).optional(),
  selectionUpdatedAt: z.string().nullable().optional(),
});
export function readSelectionDraft() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (typeof raw?.token !== "string") return;
    return { token: raw.token as string, patch: schema.parse(raw.patch) };
  } catch {
    return;
  }
}
/** A tiny tab-local journal closes the gap between a tap and an IndexedDB commit. */
export function writeSelectionDraft(value: Partial<Snapshot["preferences"]>) {
  const patch = schema.parse(value);
  if (!Object.keys(patch).length) return;
  const draft = {
    token: crypto.randomUUID(),
    patch: { ...readSelectionDraft()?.patch, ...patch },
  };
  try {
    sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    /* Main storage still handles the setting. */
  }
  return draft.token;
}
export function clearSelectionDraft(token?: string) {
  try {
    if (!token || readSelectionDraft()?.token === token)
      sessionStorage.removeItem(key);
  } catch {
    /* Optional tab journal. */
  }
}
