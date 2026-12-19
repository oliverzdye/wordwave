import { z } from "zod";
import type { Snapshot } from "./types";
import { dailyGoalSchema } from "./daily-goal";
const draftKey = (owner: string | null) =>
  owner ? "wordtide-selection-draft:" + owner : "wordtide-selection-draft";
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
export function readSelectionDraft(owner: string | null = null) {
  try {
    const raw = JSON.parse(sessionStorage.getItem(draftKey(owner)) ?? "null");
    if (typeof raw?.token !== "string") return;
    return { token: raw.token as string, patch: schema.parse(raw.patch) };
  } catch {
    return;
  }
}
/** A tiny tab-local journal closes the gap between a tap and an IndexedDB commit. */
export function writeSelectionDraft(
  value: Partial<Snapshot["preferences"]>,
  owner: string | null = null,
) {
  const patch = schema.parse(value);
  if (!Object.keys(patch).length) return;
  const draft = {
    token: crypto.randomUUID(),
    patch: { ...readSelectionDraft(owner)?.patch, ...patch },
  };
  try {
    sessionStorage.setItem(draftKey(owner), JSON.stringify(draft));
  } catch {
    /* Main storage still handles the setting. */
  }
  return draft.token;
}
export function clearSelectionDraft(
  token?: string,
  owner: string | null = null,
) {
  try {
    if (!token || readSelectionDraft(owner)?.token === token)
      sessionStorage.removeItem(draftKey(owner));
  } catch {
    /* Optional tab journal. */
  }
}
