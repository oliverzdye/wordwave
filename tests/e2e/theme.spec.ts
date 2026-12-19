import { test, expect } from "@playwright/test";

test("调色盘预览、取消、应用和重开都保留正确主题与刷词位置", async ({
  page,
}) => {
  await page.goto("/");
  const root = page.locator("html");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(root).toHaveAttribute("data-theme", "night");
  await expect(page.locator(".feed-card h1")).toHaveText("school");
  await page.locator(".feed-stage").press("ArrowDown");
  const current = page.locator(".feed-card h1");
  await expect(current).toHaveText("brother");
  const overlay = () =>
    page.locator(".feed-illustration-art").evaluate(
      (art) => getComputedStyle(art, "::after").backgroundImage,
    );
  const nightOverlay = await overlay();
  await button("刷词外观").click();
  await button("日间").click();
  await expect(root).toHaveAttribute("data-theme", "day");
  await button("取消").click();
  await expect(root).toHaveAttribute("data-theme", "night");
  await expect(current).toHaveText("brother");
  await button("刷词外观").click();
  await button("日间").click();
  await button("应用外观").click();
  await expect(current).toHaveText("brother");
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "day");
  await expect(current).toHaveText("brother");
  await expect(page.locator(".feed-frame")).toHaveCSS("color-scheme", "light");
  expect(await overlay()).toBe(nightOverlay);
  await button("更换词库或单元").click();
  await expect(page.locator(".library-picker")).toHaveCSS(
    "color-scheme",
    "light",
  );
  await page.reload();
  await page.getByRole("link", { name: "我的", exact: true }).click();
  await page.getByRole("link", { name: /刷词外观/ }).click();
  await expect(button("日间")).toHaveAttribute("aria-pressed", "true");
  await button("夜间").click();
  await button("应用外观").click();
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "night");
});

test("小屏切换日间时保留旧用户选过的沉浸背景", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await page.evaluate(() =>
    localStorage.setItem(
      "wordtide:feed-appearance",
      JSON.stringify({ mode: "ambient", scene: "ember-room" }),
    ),
  );
  await page.reload();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("刷词外观").click();
  await expect(button("夜间")).toHaveAttribute("aria-pressed", "true");
  await button("日间").click();
  await expect(button("应用外观")).toBeInViewport();
  await button("应用外观").click();
  await page.reload();
  await expect(page.locator(".feed-ambient")).toHaveAttribute(
    "data-scene",
    "ember-room",
  );
  await expect(page.locator("html")).toHaveAttribute("data-theme", "day");
  await expect(page.locator(".feed-actions")).toBeInViewport();
});
