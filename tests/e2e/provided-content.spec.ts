import { test, expect } from "@playwright/test";
import { openBooks } from "./helpers";

test("八册用户词表可选，按原表单元进入练习并保存作答", async ({ page }) => {
  await page.goto("/#mode/feed");
  for (const [grade, upperCount, lowerCount] of [
    ["三", 206, 198], ["四", 153, 111], ["五", 113, 107], ["六", 100, 112],
  ] as const) {
    for (const [volume, count] of [["上", upperCount], ["下", lowerCount]] as const) {
      await page.getByRole("button", { name: "更换词库或单元", exact: true }).click();
      const sheet = page.getByRole("dialog");
      const book = sheet.getByRole("button", { name: `${grade}年级${volume}册`, exact: true });
      await expect(book).toContainText(`${count} 个词`);
      await book.click();
      await expect(sheet.getByRole("button", { name: "Unit 6", exact: true })).toBeVisible();
      await sheet.getByRole("button", { name: "关闭词库选择" }).click();
    }
  }
  await openBooks(page, "三年级上册", "Unit 1");
  await page.getByRole("button", { name: "开始练习", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "让我们", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("let us", { exact: true })).toHaveCount(0);
  await page.getByLabel("输入英文").fill("let us");
  await page.getByRole("button", { name: "检查拼写" }).click();
  await expect(page.locator(".feedback-perfect, .feedback-combo, .feedback-combo-max")).toBeVisible();
  await page.reload();
  await expect(page.locator(".feedback-perfect, .feedback-combo, .feedback-combo-max")).toBeVisible();
  await page.getByRole("button", { name: "下一词" }).click();
  await expect(
    page.getByRole("heading", { name: "朋友", exact: true }),
  ).toBeVisible();
});

test("已下载的用户教材词表在离线刷新后仍可选择并作答", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Service Worker 离线在 Chromium 验收");
  await page.goto("/#mode/feed");
  await page.getByRole("button", { name: "更换词库或单元", exact: true }).click();
  await expect(page.getByRole("button", { name: "六年级下册", exact: true })).toContainText("112 个词");
  await expect.poll(() => page.evaluate(async () =>
      !!(await navigator.serviceWorker.getRegistration())?.active,
  )).toBe(true);
  await page.reload();
  await page.getByRole("button", { name: "更换词库或单元", exact: true }).click();
  await expect(page.getByRole("button", { name: "六年级下册", exact: true })).toContainText("112 个词");
  await context.setOffline(true);
  await page.reload();
  await openBooks(page, "六年级下册", "Unit 6");
  await page.getByRole("button", { name: "开始练习", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "飞行员", exact: true }),
  ).toBeVisible();
  await page.getByLabel("输入英文").fill("flyer");
  await page.getByRole("button", { name: "检查拼写" }).click();
  await expect(page.locator(".feedback-perfect, .feedback-combo, .feedback-combo-max")).toBeVisible();
  await context.setOffline(false);
});


test("首次默认 Level 1，换词库后刷新保留手动选择", async ({ page }) => {
  await page.goto("/#today");
  const scope = page.getByRole("button", { name: "更换练习词库或单元" });
  await expect(scope).toContainText("Polly 小班课 · Level 1");
  await expect(scope).toContainText("Unit 1–4");
  await page.getByRole("button", { name: "开始今天的练习" }).click();
  await expect(page.getByRole("heading", { name: "学校", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "稍后继续" }).click();
  await scope.click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("button", { name: "三年级上册", exact: true }).click();
  await picker.getByRole("button", { name: "Unit 2", exact: true }).click();
  await page.reload();
  await expect(scope).toContainText("三年级上册");
  await expect(scope).toContainText("Unit 2");
});
