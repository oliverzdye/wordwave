import { it, expect } from "vitest";
import { canApplyUpdate } from "../../src/pwa/register";
it("自动更新只在离开练习和词表编辑页面后刷新", () => {
  expect(canApplyUpdate("practice")).toBe(false);
  expect(canApplyUpdate("progress/data")).toBe(false);
  expect(canApplyUpdate("settings")).toBe(false);
  expect(canApplyUpdate("today")).toBe(true);
  expect(canApplyUpdate("result")).toBe(true);
  expect(canApplyUpdate("library")).toBe(true);
});
it("有未持久化记录时不自动刷新", () => {
  expect(canApplyUpdate("today", false)).toBe(false);
  expect(canApplyUpdate("result", false)).toBe(false);
});
