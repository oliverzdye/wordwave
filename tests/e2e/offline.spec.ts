import { test, expect } from "@playwright/test";
import { createWords } from "./helpers";
test("离线刷新仍能练习并保留记录", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "离线 Service Worker 在 Chromium 验收");
  await createWords(page);
  await expect
    .poll(
      () =>
        page.evaluate(
          async () =>
            !!(await navigator.serviceWorker.getRegistration())?.active,
        ),
      { timeout: 10000 },
    )
    .toBe(true);
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByLabel("输入英文")).toBeVisible();
  await page.getByLabel("输入英文").fill("apple");
  await page.getByRole("button", { name: "检查拼写" }).click();
  await expect(page.getByText("拼对了！")).toBeVisible();
  await page.reload();
  await expect(page.getByText("拼对了！")).toBeVisible();
  await context.setOffline(false);
});
