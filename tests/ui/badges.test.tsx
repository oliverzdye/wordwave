import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { BadgesList } from "../../src/features/rewards/BadgesList";
import { computeBadges, growthLevelForXp } from "../../src/learning/rewards";
import { emptySnapshot } from "../../src/storage/types";

it("徽章使用图形身份，并在大树等级显示已满级", () => {
  render(
    <BadgesList
      badges={computeBadges(emptySnapshot())}
      totalXp={700}
      totalGoalMetDays={0}
      growth={growthLevelForXp(700)}
    />,
  );
  expect(screen.getByTestId("growth-summary")).toHaveTextContent("大树");
  expect(screen.getByText("已满级")).toBeVisible();
  expect(screen.getAllByTestId(/^badge-/)).toHaveLength(8);
  expect(
    screen.getByTestId("badge-first-perfect").querySelector("svg"),
  ).toBeTruthy();
});
