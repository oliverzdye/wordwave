import { test, expect, type Page } from "@playwright/test";
import { createWords } from "./helpers";

test.use({ hasTouch: true });

async function trackAudio(page: Page) {
  await page.addInitScript(() => {
    const played: string[] = [];
    Object.assign(window, { played });
    // Exercise the fallback path for browsers without MP3 playback.
    HTMLMediaElement.prototype.canPlayType = () => "";
    class Voice {
      constructor(public text: string) {}
      onstart?: () => void;
      onend?: () => void;
    }
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: Voice });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        cancel() {},
        speak(voice: Voice) {
          played.push(voice.text);
          voice.onstart?.();
          setTimeout(() => voice.onend?.(), 80);
        },
      },
    });
  });
}
async function swipe(page: Page, x: number, y: number) {
  await page.locator(".feed-stage").evaluate(
    (el, [dx, dy]) => {
      for (const [name, list, clientX, clientY] of [
        ["touchstart", "touches", 150, 290],
        ["touchend", "changedTouches", 150 + dx, 290 + dy],
      ] as const) {
        const event = new Event(name, { bubbles: true });
        Object.defineProperty(event, list, { value: [{ clientX, clientY }] });
        el.dispatchEvent(event);
        if (name === "touchend")
          Reflect.set(window, "playedOnRelease", [...Reflect.get(window, "played")]);
      }
    },
    [x, y],
  );
}

test("刷词上下换词自动读，左右标记可以撤销，重复右滑保留原收藏", async ({
  page,
}) => {
  await trackAudio(page);
  await createWords(page);
  await page.getByText("稍后继续").click();
  await page.getByRole("link", { name: "刷词", exact: true }).click();
  const word = page.locator(".feed-card h1");
  await expect(word).toHaveText("apple");
  expect(await page.locator(".feed-actions button").evaluateAll(
    (keys) => keys.map((key) => key.getAttribute("aria-label")),
  )).toEqual(["我会了", "词卡详情", "收藏"]);
  await page.evaluate(() => (Reflect.get(window, "played").length = 0));
  await swipe(page, 30, 0);
  await swipe(page, 0, 100); // Already on the first card.
  await swipe(page, 0, -100);
  await expect(word).toHaveText("friend");
  expect(await page.evaluate(() => Reflect.get(window, "playedOnRelease"))).toEqual([
    "friend",
  ]);
  expect(await page.evaluate(() => Reflect.get(window, "played"))).toEqual([
    "friend",
  ]);
  await swipe(page, -110, 5);
  await expect(word).toHaveText("happy");
  await page.getByText("撤销").click();
  await expect(word).toHaveText("friend");
  await swipe(page, 110, 5);
  await expect(page.getByText("生词已加入收藏")).toBeVisible();
  await page.getByText("撤销").click();
  await expect(word).toHaveText("friend");
  const saved = page.getByRole("button", { name: "收藏", exact: true });
  await expect(saved).toHaveAttribute("aria-pressed", "false");
  await saved.click();
  await expect(
    page.getByRole("status").filter({ hasText: "已收藏" }),
  ).toBeVisible();
  await swipe(page, 110, 5);
  await expect(word).toHaveText("happy");
  await swipe(page, 0, 105);
  await expect(saved).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(word).toHaveText("friend");
});

test("五选一可切回全键盘，恢复草稿后连续拼对、朗读、自动到结果", async ({
  page,
}) => {
  await trackAudio(page);
  await createWords(page, "apple = 苹果\nfriend = 朋友");
  await page.evaluate(() => (Reflect.get(window, "played").length = 0));
  const pad = page.locator(".spelling-keyboard");
  if (!(await pad.locator(".spelling-choices").count()))
    await pad.getByText("五选一").click();
  await pad.getByText("全键盘").click();
  await expect(pad.getByRole("button", { name: "切换大写" })).toBeVisible();
  await pad.getByText("五选一").click();
  const spell = async (letters: string) => {
    for (const letter of letters) {
      const choices = pad.locator(".spelling-choices button");
      await expect(choices).toHaveCount(5);
      expect(new Set(await choices.allTextContents()).size).toBe(5);
      await pad.getByRole("button", { name: letter, exact: true }).click();
    }
  };
  await spell("ap");
  await page.reload();
  await expect(page.getByLabel("输入英文")).toHaveValue("ap");
  await spell("ple");
  await expect(page.locator(".feedback")).toBeVisible();
  await expect(page.getByRole("heading", { name: "朋友" })).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, "played"))).toEqual([
    "apple",
  ]);
  if (await page.evaluate(() => matchMedia("(pointer: coarse)").matches)) {
    const keys = pad.locator(".spelling-choices button");
    await keys.nth(2).hover();
    await expect.poll(() => keys.evaluateAll((buttons) => new Set(
      buttons.map((b) => getComputedStyle(b).backgroundColor),
    ).size)).toBe(1);
  }
  await spell("friend");
  await expect(
    page.getByRole("heading", { name: "这一轮，认真完成啦。" }),
  ).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, "played"))).toEqual([
    "apple",
    "friend",
  ]);
});

test("答错不跳题，重拼正确后无语音也能继续", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "speechSynthesis", { value: undefined }),
  );
  await createWords(page);
  await page.getByLabel("输入英文").fill("aplle");
  await page.getByText("检查拼写").click();
  await expect(page.getByText("差一点点！")).toBeVisible();
  await page.getByText("收起答案，再拼一次").click();
  await page.getByLabel("再拼一次", { exact: true }).fill("apple");
  await expect(page.getByText("这次拼对了！")).toBeVisible();
  await expect(page.getByRole("heading", { name: "朋友" })).toBeVisible();
});

test("两本教材分别续练，词库面板显示上次单元", async ({ page }) => {
  await page.goto("/#today");
  const scope = page.getByRole("button", { name: "更换练习词库或单元" });
  const pause = page.getByText("稍后继续");
  const input = page.getByLabel("输入英文");
  await page.getByText("开始今天的练习").click();
  await input.fill("sc");
  await pause.click();
  await scope.click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("button", { name: "三年级上册", exact: true }).click();
  await picker.getByRole("button", { name: "Unit 2", exact: true }).click();
  await page.getByText("开始今天的练习").click();
  await input.fill("zz");
  await pause.click();
  await page.reload();
  await scope.click();
  await picker.getByText("继续上次 · Unit 1–4").click();
  await page.getByRole("button", { name: "继续练习", exact: true }).click();
  await expect(input).toHaveValue("sc");
  await pause.click();
  await scope.click();
  await picker.getByText("继续上次 · Unit 2", { exact: true }).click();
  await page.getByRole("button", { name: "继续练习", exact: true }).click();
  await expect(input).toHaveValue("zz");
});

test("单词图片加载时保留可见的备用图，失败后用同一场景", async ({ page }) => {
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/feed/atlas/school.webp", async (route) => {
    await hold;
    await route.abort();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const art = page.locator(".feed-illustration-word");
  const fallback = page.locator(".feed-illustration-fallback");
  let scene: string | null = null;
  try {
    await expect(art).toHaveAttribute("src", "/feed/atlas/school.webp");
    await expect(art).toHaveCSS("opacity", "0");
    await expect(fallback).toBeVisible();
    await expect.poll(() => fallback.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    scene = await fallback.getAttribute("src");
    expect(scene).toMatch(/\/feed\/comic\//);
  } finally {
    release();
  }
  await expect(art).toHaveAttribute("src", scene!);
  await expect(art).toHaveCSS("opacity", "1");
  await expect(fallback).toHaveCount(0);
});
