import { it, expect } from "vitest";
import { canApplyUpdate } from "../../src/pwa/register";
it("自动更新只在非全屏页面刷新", () => {
  expect(canApplyUpdate("practice")).toBe(false);
  expect(canApplyUpdate("feed")).toBe(false);
  expect(canApplyUpdate("today")).toBe(true);
  expect(canApplyUpdate("result")).toBe(true);
  expect(canApplyUpdate("library")).toBe(true);
  expect(canApplyUpdate("progress")).toBe(true);
});
it("有未持久化记录时不自动刷新", () => {
  expect(canApplyUpdate("today", false)).toBe(false);
  expect(canApplyUpdate("result", false)).toBe(false);
});
