import { expect, type Page } from "@playwright/test";
export async function openBooks(page: Page, title = "浏览器验收词表", unit?: string) {
  await page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "刷词", exact: true }).click();
  await page.getByRole("button", { name: "更换词库或单元", exact: true }).click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("button", { name: title, exact: true }).click();
  if (unit) await picker.getByRole("button", { name: unit, exact: true }).click();
  await expect(picker).toBeHidden();
  await page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "练习", exact: true }).click();
  await page.getByRole("button", { name: "单元练习" }).click();
}
export async function createWords(
  page: Page,
  words = "apple = 苹果\nfriend = 朋友\nhappy = 高兴的",
  wholeUnit = false,
) {
  await page.goto("/#today");
  await expect(page.getByRole("heading", { name: "今天的练习" })).toBeVisible();
  await page.getByRole("link", { name: "我的", exact: true }).click();
  await page.getByRole("link", { name: "词表与备份" }).click();
  await page.getByLabel("词表名称", { exact: true }).fill("浏览器验收词表");
  await page.getByLabel("单词与中文").fill(words);
  await page.getByRole("button", { name: "保存词表", exact: true }).click();
  await expect(page.getByText("词表已保存，可以开始练习了。")).toBeVisible();
  await openBooks(page);
  await page
    .getByRole("button", {
      name: wholeUnit ? "练整个单元" : "开始练习",
      exact: true,
    })
    .click();
  await expect(page.getByLabel("输入英文")).toBeVisible();
}
