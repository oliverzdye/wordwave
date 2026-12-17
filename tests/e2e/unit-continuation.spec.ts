import { test, expect } from "@playwright/test";
import { createWords, openBooks } from "./helpers";

test("跨天重新选择单元时跳过已练词，刷新后继续保留进度", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-01T04:00:00Z"));
  await createWords(page);
  await page.getByLabel("输入英文").fill("apple");
  await page.getByRole("button", { name: "检查拼写" }).click();
  await expect(
    page.getByRole("button", { name: "下一词", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "稍后继续" }).click();

  await page.clock.setFixedTime(new Date("2026-11-04T04:00:00Z"));
  await page.reload();
  await openBooks(page);
  await page.getByRole("button", { name: "开始练习", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "朋友", exact: true }),
  ).toBeVisible();
  await page.getByLabel("输入英文").fill("friend");
  await page.getByRole("button", { name: "检查拼写" }).click();
  await expect(
    page.getByRole("button", { name: "下一词", exact: true }),
  ).toBeEnabled();
  await page.reload();
  await page.getByRole("button", { name: "稍后继续" }).click();
  await openBooks(page);
  await page.getByRole("button", { name: "开始练习", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "高兴的", exact: true }),
  ).toBeVisible();
});
