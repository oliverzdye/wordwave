import { webkit, expect } from "@playwright/test";
import { resolve } from "node:path";

const browser = await webkit.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== "https://wordwave.test") return route.abort();
    return route.fulfill({
      path: resolve("ios/App/App/public", url.pathname.slice(1) || "index.html"),
    });
  });
  await page.goto("https://wordwave.test/");
  await page.getByText("探索", { exact: true }).first().tap();
  await page.getByText("试试早餐桌").tap();
  await expect(page.getByRole("heading", { name: "早餐桌" })).toBeVisible();
  await page.getByText("返回探索").tap();
  for (const tab of ["练习", "我的", "刷词"]) {
    await page.getByText(tab, { exact: true }).first().tap();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
  expect(errors).toEqual([]);
  console.log("iOS WebKit smoke passed");
} finally {
  await browser.close();
}
