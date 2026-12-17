import { test, expect, type Locator, type Page } from "@playwright/test";
import { createWords } from "./helpers";
import { mockBrowserSpeech } from "./speech";

test.use({ hasTouch: true });

/**
 * 触屏模拟下用 tap；WebKit 的触摸模拟不会为键盘按钮合成 click
 * （键盘容器在 pointerdown 上 preventDefault），非移动端项目改用 click。
 */
async function press(locator: Locator, touch: boolean) {
  if (touch) await locator.tap();
  else await locator.click();
}

async function typeOnPad(page: Page, answer: string, touch: boolean) {
  const pad = page.getByRole("group", { name: "拼写键盘" });
  // 阶段切换会重建键盘节点：先等它稳定，避免操作到已被替换的旧节点。
  await expect(async () => {
    await pad.scrollIntoViewIfNeeded();
  }).toPass();
  const top = await pad.evaluate((el) => el.getBoundingClientRect().top);
  for (const letter of answer) {
    await press(pad.getByRole("button", { name: letter, exact: true }), touch);
  }
  await expect(pad).toBeVisible();
  expect(
    await pad.evaluate((el) => el.getBoundingClientRect().top),
  ).toBeCloseTo(top, 0);
}

for (const width of [320, 390]) {
  test(`${width}px keeps the in-app keyboard steady while spelling`, async ({
    page,
    isMobile,
    browserName,
  }) => {
    test.skip(!isMobile && browserName !== "webkit", "Mobile viewport only");
    const touch = !!isMobile;
    await page.setViewportSize({ width, height: 844 });
    await mockBrowserSpeech(page);
    await createWords(page, "apple = 苹果");
    const answer = page.getByLabel("输入英文");

    await expect(page.locator("html")).toHaveCSS("touch-action", "pan-x pan-y");
    await typeOnPad(page, "apple", touch);
    await expect(answer).toHaveValue("apple");
    await expect(answer).not.toBeFocused();
    await press(page.getByRole("button", { name: "检查拼写" }), touch);
    await expect(page.locator(".feedback")).toBeVisible();
  });
}
