import { it, expect } from "vitest";
import { projectReview, isDue, addDays } from "../../src/learning/review";
import type { Attempt } from "../../src/learning/types";
function event(
  date: string,
  outcome: Attempt["outcome"] = "independent",
  id = date,
): Attempt {
  return {
    id,
    sessionId: id,
    entryId: "w",
    lexiconId: "l",
    contentVersion: "1",
    answeredAt: date + "T12:00:00Z",
    localDate: date,
    outcome,
    answer: "word",
  };
}
it("依次完成 1/3/7/14/30 天后掌握", () => {
  const dates = [
    "2026-10-22",
    "2026-10-23",
    "2026-10-26",
    "2026-11-02",
    "2026-11-16",
    "2026-12-16",
  ];
  const due = [
    "2026-10-23",
    "2026-10-26",
    "2026-11-02",
    "2026-11-16",
    "2026-12-16",
    null,
  ];
  dates.forEach((_, i) => {
    const state = projectReview(dates.slice(0, i + 1).map((d) => event(d))).w;
    expect(state.dueDate).toBe(due[i]);
    expect(state.mastered).toBe(i === 5);
  });
});
it("同日、提前和重复事件不推进复习", () => {
  const a = event("2026-10-22");
  const state = projectReview([
    a,
    a,
    event("2026-10-22", "independent", "second"),
  ]).w;
  expect(state.stage).toBe(1);
  expect(state.dueDate).toBe("2026-10-23");
  const later = projectReview([a, event("2026-10-23"), event("2026-10-24")]).w;
  expect(later.stage).toBe(2);
  expect(later.dueDate).toBe("2026-10-26");
  expect(isDue(later, "2026-10-26")).toBe(true);
});
it("错误和辅助回次日，时钟回退不缩短未来时间", () => {
  const past = [event("2026-10-22"), event("2026-10-23")];
  expect(
    projectReview([...past, event("2026-10-24", "incorrect")]).w,
  ).toMatchObject({ stage: 0, dueDate: "2026-10-25", mistakes: 1 });
  expect(
    projectReview([...past, event("2026-10-24", "assisted")]).w,
  ).toMatchObject({ stage: 0, dueDate: "2026-10-25", mistakes: 0 });
  const back = {
    ...event("2026-10-20", "incorrect"),
    answeredAt: "2026-10-24T12:00:00Z",
  };
  expect(projectReview([...past, back]).w.dueDate).toBe("2026-10-26");
});
it.each([
  ["2024-02-28", 1, "2024-02-29"],
  ["2026-03-08", 1, "2026-03-09"],
  ["2026-12-31", 3, "2027-01-03"],
])("按日历加天 %s", (date, days, want) =>
  expect(addDays(date, days)).toBe(want),
);
