import { expect, it } from "vitest";
import { emptySnapshot } from "../../src/storage/types";
import { computeBadges, growthLevelForXp } from "../../src/learning/rewards";

it("成长等级在 XP 边界上稳定切换，并在大树阶段标记已满级", () => {
  expect(growthLevelForXp(0).name).toBe("种子");
  expect(growthLevelForXp(99).name).toBe("种子");
  expect(growthLevelForXp(100).name).toBe("新芽");
  expect(growthLevelForXp(299).name).toBe("新芽");
  expect(growthLevelForXp(300).name).toBe("小树");
  expect(growthLevelForXp(699).name).toBe("小树");
  expect(growthLevelForXp(700)).toMatchObject({
    id: "tree",
    name: "大树",
    nextXp: null,
    progress: 1,
  });
});

it("每个徽章都有成长阶段和可渲染的图形类型", () => {
  const allowedLevels = new Set(["seed", "sprout", "sapling", "tree"]);
  const allowedIcons = new Set([
    "spark",
    "flame",
    "target",
    "shield",
    "tree",
    "crown",
  ]);
  for (const badge of computeBadges(emptySnapshot())) {
    expect(allowedLevels.has(badge.level)).toBe(true);
    expect(allowedIcons.has(badge.icon)).toBe(true);
  }
});
