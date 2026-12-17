import { test, expect } from "@playwright/test";
import { createWords } from "./helpers";
test("完整拼写、刷新续接、结果和错词重练", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    class FakeUtterance {
      text: string;
      lang = "";
      rate = 1;
      constructor(text: string) {
        this.text = text;
      }
    }
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: FakeUtterance,
    });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: { cancel() {}, speak() {} },
    });
  });
  await createWords(page);
  await expect(page.getByText("apple", { exact: true })).toHaveCount(0);
  await page.getByLabel("输入英文").fill("appel");
  await page.getByRole("button", { name: "检查拼写" }).click();
  await expect(page.getByText("差一点点！")).toBeVisible();
  await expect(page.getByTestId("answer-celebration")).toHaveCount(0);
  await expect(page.locator(".answer-word")).toHaveText("apple");
  await expect(
    page.getByRole("button", { name: "朗读正确答案", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("音节记忆", { exact: true })).toBeVisible();
  await expect(page.locator(".answer-word")).toHaveText("apple");
  await page.reload();
  await expect(page.getByText("差一点点！")).toBeVisible();
  await expect(page.locator(".answer-word")).toHaveText("apple");
  await page.getByRole("button", { name: "下一词" }).click();
  await page.getByLabel("输入英文").fill("friend");
  await page.getByLabel("输入英文").press("Enter");
  await expect(page.locator(".feedback-perfect, .feedback-combo, .feedback-combo-max")).toBeVisible();
  const celebration = page.getByTestId("answer-celebration");
  await expect(celebration).toBeVisible();
  await expect(celebration.getByText("+10 XP")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "朗读正确答案", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "下一词" }).press("Enter");
  await expect(page.getByTestId("answer-celebration")).toHaveCount(0);
  await expect(page.locator(".answer-word")).toHaveCount(0);
  await page.getByRole("button", { name: "查看答案", exact: true }).click();
  await expect(page.getByText("先把答案记住！")).toBeVisible();
  await expect(page.getByTestId("answer-celebration")).toHaveCount(0);
  await page.getByRole("button", { name: "看看本轮收获" }).click();
  await expect(
    page.getByRole("heading", { name: "这一轮，认真完成啦。" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "再练这些词" }).click();
  await expect(
    page.getByRole("heading", { name: "苹果", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: `docs/acceptance/screenshots/${info.project.name}-practice.png`,
  });
  expect(errors).toEqual([]);
});

test("提示后答对只显示温和反馈，不显示强庆祝", async ({ page }) => {
  await createWords(page);
  await page.getByRole("button", { name: "给我一点提示" }).click();
  await page.getByLabel("输入英文").fill("apple");
  await page.getByRole("button", { name: "检查拼写" }).click();
  await expect(page.getByText("用提示拼对了！")).toBeVisible();
  await expect(page.getByTestId("answer-celebration")).toHaveCount(0);
});

test("字母格支持点选、退格和键盘修改，卡片在各尺寸不溢出", async ({
  page,
}, info) => {
  await createWords(page);
  await expect(page.locator(".letter-slot")).toHaveCount(5);
  if (info.project.name === "chrome-mobile")
    await page.locator(".letter-slot").first().tap();
  else await page.locator(".letter-slot").first().click();
  await expect(page.getByLabel("输入英文")).toBeFocused();
  await page.keyboard.type("applx");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("e");
  await expect(page.getByLabel("输入英文")).toHaveValue("apple");
  await page.locator(".letter-slot").nth(1).click();
  await page.keyboard.press("Delete");
  await page.keyboard.type("P");
  await expect(page.getByLabel("输入英文")).toHaveValue("aPple");
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByLabel("输入英文").fill("ap");
    await expect(
      page.getByRole("button", { name: "检查拼写" }),
    ).toBeInViewport();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `docs/acceptance/screenshots/cards-${info.project.name}-${width}.png`,
    });
    await page.getByLabel("输入英文").fill("the United States of America");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const bounds = await page.locator(".letter-slots").evaluate((el) => {
      const box = el.getBoundingClientRect();
      return [...el.children].every(
        (slot) => slot.getBoundingClientRect().right <= box.right + 1,
      );
    });
    expect(bounds).toBe(true);
    if (width === 320)
      await page.screenshot({
        path: `docs/acceptance/screenshots/cards-long-${info.project.name}.png`,
      });
  }
  await page.getByLabel("输入英文").fill("apple");
  await page.getByLabel("输入英文").press("Enter");
  // 触屏设备不抢焦点（避免弹出系统键盘），改用点按进入下一词。
  const coarse = await page.evaluate(
    () => window.matchMedia("(pointer: coarse)").matches,
  );
  if (coarse) await page.getByRole("button", { name: "下一词" }).tap();
  else {
    await expect(page.getByRole("button", { name: "下一词" })).toBeFocused();
    await page.keyboard.press("Enter");
  }
  await expect(
    page.getByRole("heading", { name: "朋友", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("输入英文")).toHaveValue("");
});
test("窄屏无横向溢出，导航与内容可以使用", async ({ page }) => {
  await page.goto("/#today");
  await expect(
    page.getByRole("heading", { name: "今天的练习" }),
  ).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(
      page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "我的", exact: true }),
    ).toBeVisible();
  }
});
