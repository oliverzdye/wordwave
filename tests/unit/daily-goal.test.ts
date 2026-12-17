import { expect, it } from "vitest";
import { emptySnapshot } from "../../src/storage/types";
import {
  parseBackup,
  serializeBackup,
  validateSnapshot,
} from "../../src/storage/backup";
import {
  clearSelectionDraft,
  readSelectionDraft,
  writeSelectionDraft,
} from "../../src/storage/selection-draft";

it.each([1, 23, 1000])("每日词数 %i 可通过备份和偏好草稿保留", (goal) => {
  const data = emptySnapshot();
  Object.assign(data.preferences, { dailyGoal: goal });
  expect(parseBackup(serializeBackup(data)).data.preferences.dailyGoal).toBe(
    goal,
  );
  clearSelectionDraft();
  writeSelectionDraft({ dailyGoal: goal });
  expect(readSelectionDraft()?.patch.dailyGoal).toBe(goal);
  clearSelectionDraft();
});

it.each([0, -1, 1.5, 1001])("备份拒绝无效每日词数 %i", (goal) => {
  const data = emptySnapshot();
  Object.assign(data.preferences, { dailyGoal: goal });
  expect(() => validateSnapshot(data)).toThrow();
});
