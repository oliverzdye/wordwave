import { test, expect, type Page } from "@playwright/test";
import { createWords, openBooks } from "./helpers";

test("复习本和单元练习使用明确的页首返回路径", async ({ page }) => {
  await createWords(page);
  await page.getByLabel("输入英文").fill("apple");
  await page.getByRole("button", { name: "检查拼写" }).click();
  await expect(page.getByText("拼对了！")).toBeVisible();
  await page.getByRole("button", { name: "稍后继续" }).click();
  await page.getByRole("button", { name: "我的复习本", exact: true }).click();
  await expect(page.getByRole("heading", { name: "暂无到期词" })).toBeVisible();
  const task = page.getByRole("region", { name: "复习任务" });
  await expect(task.getByText(/下次复习在/)).toBeVisible();
  const schedule = task.locator("summary").filter({ hasText: "为什么这样复习？" });
  const intervals = task.getByText("1、3、7、14、30 天", { exact: true });
  await expect(intervals).toBeHidden();
  await schedule.focus();
  await schedule.press("Enter");
  await expect(intervals).toBeVisible();
  await expect(page.getByRole("link", { name: "阅读遗忘曲线研究" })).toHaveCount(0);
  await expect(page).toHaveTitle("WordWave");
  await expect(page.getByRole("button", { name: "回到词库" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "开始复习" })).toHaveCount(0);
  await page.getByRole("link", { name: "返回练习" }).click();
  await expect(page).toHaveURL(/#today$/);
  await page.getByRole("button", { name: "单元练习" }).click();
  await expect(page.getByRole("heading", { name: "拼写练习" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "打乱顺序" })).toBeVisible();
  await expect(page.getByRole("button", { name: "刷本单元" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "练习", exact: true })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "返回练习" }).click();
  await expect(page).toHaveURL(/#today$/);
  await page.goto("/#review?from=progress");
  await expect(page).toHaveURL(/#review$/);
  await page.getByRole("link", { name: "返回练习" }).click();
  await expect(page).toHaveURL(/#today$/);
});

test("旧刷词选择地址直接回到刷词，页面内只有一个选择入口", async ({ page }) => {
  for (const old of ["books?from=feed", "books/provided%3Apolly-foreign-s1?from=feed"]) {
    await page.goto("/#" + old);
    await expect(page).toHaveURL(/#mode\/feed$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "更换词库或单元", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "选择词库" })).toBeVisible();
    await expect(page).toHaveURL(/#mode\/feed$/);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  }
});

test("刷词和练习共用词库面板，选词库或单元时地址保持不变", async ({ page }) => {
  await createWords(page);
  await page.getByRole("button", { name: "稍后继续" }).click();
  const nav = page.getByRole("navigation", { name: "主导航" });
  for (const [label, trigger, hash] of [
    ["练习", "更换练习词库或单元", "today"],
    ["刷词", "更换词库或单元", "mode/feed"],
  ]) {
    await nav.getByRole("link", { name: label, exact: true }).click();
    await page.getByRole("button", { name: trigger, exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "选择词库" });
    await expect(sheet).toBeVisible();
    await expect(page).toHaveURL(new RegExp("#" + hash + "$"));
    await sheet.getByRole("button", { name: "校内同步" }).click();
    await sheet.getByRole("searchbox").fill("三年级上");
    await sheet.getByRole("button", { name: "三年级上册", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "选择单元" })).toBeVisible();
    await expect(page).toHaveURL(new RegExp("#" + hash + "$"));
    await page.getByRole("button", { name: "关闭词库选择" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
  }
});

test("我的聚焦常用入口，收藏在独立页面可练习", async ({ page }) => {
  await createWords(page);
  await page.getByRole("button", { name: "稍后继续" }).click();
  const nav = page.getByRole("navigation", { name: "主导航" });
  await nav.getByRole("link", { name: "刷词", exact: true }).click();
  const favorite = page.getByRole("button", { name: "收藏", exact: true });
  if (await page.evaluate(() => matchMedia("(hover: hover)").matches)) {
    await favorite.hover();
  } else {
    await page.keyboard.press("Tab");
    await favorite.focus();
  }
  await expect(favorite.getByText("收藏", { exact: true })).toBeVisible();
  await favorite.click();
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status").filter({ hasText: "已收藏" })).toBeVisible();
  await nav.getByRole("link", { name: "我的", exact: true }).click();
  await expect(page.getByRole("heading", { name: "我的", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "我的进步", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "复习本", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "选择词库", exact: true })).toHaveCount(0);
  await expect(page.getByText("每日目标", { exact: true })).toHaveCount(0);

  await page.getByRole("link", { name: /刷词外观/ }).click();
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await expect(page).toHaveURL(/#progress$/);
  await page.getByRole("link", { name: /单词收藏.*1 个词/ }).click();
  await expect(page).toHaveURL(/#progress\/favorites$/);
  await expect(page.getByRole("heading", { name: "浏览器验收词表" })).toBeVisible();
  await page.getByRole("button", { name: "练收藏的词" }).click();
  await expect(page.getByLabel("输入英文")).toBeVisible();
});

test("四个主导航入口可切换，词库从刷词进入", async ({ page }) => {
  await page.goto("/#today");
  const nav = page.getByRole("navigation", { name: "主导航" });
  const links = nav.getByRole("link");
  await expect(links).toHaveText(["刷词", "探索", "练习", "我的"]);
  await expect(nav.getByRole("link", { name: "练习" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  for (const [label, hash] of [
    ["刷词", "mode/feed"],
    ["探索", "mode/explore"],
    ["我的", "progress"],
    ["练习", "today"],
  ]) {
    const link = nav.getByRole("link", { name: label, exact: true });
    await link.click();
    await expect(page).toHaveURL(new RegExp("#" + hash + "$"));
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(links).toHaveCount(4);
  }
  await page.goBack();
  await expect(nav.getByRole("link", { name: "我的", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await nav.getByRole("link", { name: "刷词", exact: true }).click();
  await page.getByRole("button", { name: "更换词库或单元", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "选择词库" })).toBeVisible();
  await page.getByRole("button", { name: "关闭词库选择" }).click();
  await expect(page).toHaveURL(/#mode\/feed$/);
  await page.goto("/#feed/explore");
  await expect(page.getByRole("heading", { name: "拍照探索" })).toBeVisible();
  await expect(page).toHaveURL(/#mode\/explore$/);
  await nav.getByRole("link", { name: "刷词", exact: true }).click();
  await expect(page.getByRole("button", { name: "更换词库或单元" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "刷词外观" })).toHaveCount(0);
  await page.getByRole("button", { name: "刷词外观" }).click();
  await expect(page).toHaveURL(/#mode\/feed\/background$/);
});

async function finishRound(page: Page, words: string[], complete = true) {
  for (let i = 0; i < words.length; i++) {
    await page.getByLabel("输入英文").fill(words[i]);
    await page.getByRole("button", { name: "检查拼写" }).click();
    await expect(page.locator(".feedback-perfect, .feedback-combo, .feedback-combo-max")).toBeVisible();
    await page
      .getByRole("button", {
        name: complete && i === words.length - 1 ? "看看本轮收获" : "下一词",
        exact: true,
      })
      .click();
  }
}
test("11词在同一轮练习，暂停可续练且完成后可补练", async ({
  page,
}) => {
  const words = [
    "apple",
    "friend",
    "happy",
    "cat",
    "dog",
    "book",
    "pen",
    "sun",
    "moon",
    "tree",
    "bird",
  ];
  await createWords(
    page,
    words.map((w, i) => `${w} = 中文${i + 1}`).join("\n"),
    true,
  );
  await page.getByRole("button", { name: "给我一点提示" }).click();
  await page.getByLabel("输入英文").fill("zzzzz");
  await page.getByRole("button", { name: "检查拼写" }).click();
  await expect(page.getByText("差一点点！")).toBeVisible();
  await expect(page.getByLabel("音节记忆", { exact: true })).toBeVisible();
  await expect(page.getByLabel("再拼一次")).toHaveCount(0);
  await page.getByRole("button", { name: "下一词", exact: true }).click();
  await expect(page.getByRole("progressbar", { name: "本轮进度" })).toHaveAttribute("aria-valuemax", "11");
  await finishRound(page, words.slice(1, 10), false);
  await page.getByRole("button", { name: "稍后继续" }).click();
  const resumeTask = page.getByRole("region", { name: "继续上次的练习" });
  await expect(resumeTask.getByText(/本轮第 11 \/ 11 题/)).toBeVisible();
  await expect(resumeTask.getByRole("progressbar")).toHaveCount(0);
  await expect(page.getByRole("progressbar", { name: "今天的练习进度" })).toBeVisible();
  await expect(page.getByText(/排到后面几天/)).toHaveCount(0);
  await page.getByRole("button", { name: "继续练习", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "中文11", exact: true }),
  ).toBeVisible();
  // 续练最后一词后仍可补练本轮最初的错词。
  await finishRound(page, ["bird"]);
  await page.getByRole("button", { name: "再练这些词" }).click();
  await expect(
    page.getByRole("heading", { name: "中文1", exact: true }),
  ).toBeVisible();
  await finishRound(page, ["apple"]);
  await expect(page.getByRole("button", { name: "再练这些词" })).toHaveCount(0);
  await page.getByRole("button", { name: "今天先到这里" }).click();
  await expect(page.getByRole("heading", { name: "今日目标已达成" })).toBeVisible();
  await page.getByRole("button", { name: "再练一轮", exact: true }).click();
  await expect(page.getByRole("button", { name: "检查拼写" })).toBeVisible();
});
test("完整练完11词后可以补练错词，无需切换轮次", async ({ page }) => {
  const words = [
    "apple",
    "friend",
    "happy",
    "cat",
    "dog",
    "book",
    "pen",
    "sun",
    "moon",
    "tree",
    "bird",
  ];
  await createWords(
    page,
    words.map((w, i) => `${w} = 中文${i + 1}`).join("\n"),
    true,
  );
  await page.getByRole("button", { name: "查看答案", exact: true }).click();
  await page.getByRole("button", { name: "下一词", exact: true }).click();
  await finishRound(page, words.slice(1));
  await page.getByRole("button", { name: "再练这些词" }).click();
  await finishRound(page, ["apple"]);
  await expect(page.getByRole("button", { name: "回到原来的练习" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "再练这些词" })).toHaveCount(0);
});
test("草稿刷新、答案收起重拼与继续练习可以连续使用", async ({ page }, info) => {
  await createWords(page);
  await page.getByLabel("输入英文").fill("app");
  await page.reload();
  await expect(page.getByLabel("输入英文")).toHaveValue("app");
  const firstScreen = async (button: string) => {
    const area = (await page.locator(".wordtide-study-page").boundingBox())!;
    const bounds = (await page.getByRole("button", { name: button, exact: true }).boundingBox())!;
    expect(bounds.y).toBeGreaterThanOrEqual(area.y);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(area.y + area.height);
  };
  await firstScreen("检查拼写");
  await firstScreen("查看答案");
  await page.getByRole("button", { name: "查看答案", exact: true }).click();
  await expect(page.locator(".answer-word")).toHaveText("apple");
  await firstScreen("收起答案，再拼一次");
  await firstScreen("下一词");
  await expect(page.getByLabel("再拼一次")).toHaveCount(0);
  await page.getByRole("button", { name: "收起答案，再拼一次" }).click();
  await expect(page.locator(".answer-word")).toHaveCount(0);
  await firstScreen("再检查");
  await firstScreen("查看答案");
  await firstScreen("下一词");
  await page.getByLabel("再拼一次").fill("apple");
  await page.getByRole("button", { name: "再检查", exact: true }).click();
  await expect(page.getByText("这次拼对了！")).toBeVisible();
  await page.getByRole("button", { name: "稍后继续" }).click();
  await expect(
    page.getByRole("button", { name: "继续练习", exact: true }),
  ).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(
      page.getByRole("button", { name: "继续练习", exact: true }),
    ).toBeInViewport();
    await page.screenshot({
      path: `docs/acceptance/screenshots/journey-${info.project.name}-${width}.png`,
    });
  }
  await page.getByText("每日目标", { exact: true }).click();
  await page.getByRole("button", { name: "15 个", exact: true }).click();
  await expect(page.getByRole("progressbar", { name: "今天的练习进度" })).toHaveAttribute("max", "15");
  await page.getByRole("button", { name: "练习记录", exact: true }).click();
  await expect(page.getByRole("heading", { name: "练习记录", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "练习", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("累计练习词数", { exact: true })).toBeVisible();
  await expect(page.getByText("作答次数").locator("..")).toContainText("1 次");
});
test("词表修订和归档保留历史，原练习继续使用原题", async ({ page }) => {
  await createWords(page);
  await page.getByLabel("输入英文").fill("apple");
  await page.getByRole("button", { name: "检查拼写" }).click();
  await expect(page.locator(".feedback-perfect, .feedback-combo, .feedback-combo-max")).toBeVisible();
  await page.getByRole("button", { name: "稍后继续" }).click();
  await page.getByRole("link", { name: "我的", exact: true }).click();
  await page.getByRole("link", { name: "词表与备份" }).click();
  await page.getByRole("button", { name: "编辑 浏览器验收词表" }).click();
  await page.getByLabel("第 2 个中文", { exact: true }).fill("好友");
  const kind = page.locator('summary[aria-label="第 2 个词类"]');
  await kind.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "短语", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(kind).toBeFocused();
  await kind.click();
  await page.getByRole("button", { name: "短语", exact: true }).click();
  await expect(kind).toHaveText("短语");
  await page.getByRole("group", { name: "第 2 个大小写要求" })
    .getByRole("button", { name: "按原文大小写", exact: true }).click();
  await page.getByRole("button", { name: "保存修改", exact: true }).click();
  await expect(
    page.getByText("词表已更新，已有学习记录已保留。"),
  ).toBeVisible();
  await page.getByRole("link", { name: "练习", exact: true }).click();
  await page.getByRole("button", { name: "继续练习", exact: true }).click();
  await page.getByRole("button", { name: "下一词", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "朋友", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "稍后继续" }).click();
  await page.getByRole("link", { name: "我的", exact: true }).click();
  await page.getByRole("link", { name: "词表与备份" }).click();
  await page.getByRole("button", { name: "归档 浏览器验收词表" }).click();
  await expect(
    page.getByRole("button", { name: "恢复 浏览器验收词表" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "练习", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "继续练习", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "我的", exact: true }).click();
  await page.getByRole("link", { name: "词表与备份" }).click();
  await page.getByRole("button", { name: "恢复 浏览器验收词表" }).click();
  await page.getByRole("button", { name: "删除 浏览器验收词表" }).click();
  await page.getByRole("button", { name: "确认删除词表", exact: true }).click();
  await expect(
    page.getByText("词表已删除，历史学习记录已保留。"),
  ).toBeVisible();
  await page.getByRole("link", { name: "练习", exact: true }).click();
  await page.getByRole("button", { name: "练习记录", exact: true }).click();
  await expect(page.getByText("作答次数").locator("..")).toContainText("1 次");
});
test("年级和所选单元刷新后保留，歧义同义表达不判错", async ({ page }) => {
  await page.goto("/#progress");
  await openBooks(page, "六年级上册", "Unit 1");
  await openBooks(page, "三年级上册", "Unit 1");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Unit 1", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "练整个单元", exact: true }).click();
  // 三上 Unit 1 按原表顺序出题：let's 接受 let us，其余按原拼写。
  await finishRound(
    page,
    ["let us", "friend", "meet", "you", "play", "happy", "new", "do", "they"],
    false,
  );
  // everyone 与 everybody 同义：表达有效，但不算练到目标词。
  await expect(
    page.getByRole("heading", { name: "每个人，人人", exact: true }),
  ).toBeVisible();
  await page.getByLabel("输入英文").fill("everybody");
  await page.getByRole("button", { name: "检查拼写" }).click();
  await expect(page.getByText(/意思相同/)).toBeVisible();
  await page.getByRole("button", { name: "下一词", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "九", exact: true }),
  ).toBeVisible();
});
test("短语复习不继承教材的词类筛选", async ({ page }) => {
  await createWords(page, "apple = 苹果\nget up = 起床");
  await page.getByRole("button", { name: "稍后继续" }).click();
  await openBooks(page);
  await page.getByRole("checkbox", { name: "单词", exact: true }).uncheck();
  await page.getByRole("checkbox", { name: "短语", exact: true }).check();
  await page.getByRole("button", { name: "练整个单元", exact: true }).click();
  await page.getByLabel("输入英文").fill("zzz");
  await page.getByRole("button", { name: "检查拼写" }).click();
  await expect(page.getByText("差一点点！")).toBeVisible();
  await page.getByRole("button", { name: "稍后继续" }).click();
  await openBooks(page);
  await page.getByRole("checkbox", { name: "短语", exact: true }).uncheck();
  await page.getByRole("checkbox", { name: "单词", exact: true }).check();
  await page.getByRole("link", { name: "练习", exact: true }).click();
  await page.getByRole("button", { name: /我的复习本/ }).click();
  await page.getByRole("button", { name: "错词本", exact: true }).click();
  await page.getByRole("button", { name: "开始复习", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "起床", exact: true }),
  ).toBeVisible();
});


test("我会了会跳过卡片，刷新保留，撤销或重新刷可恢复", async ({ page }) => {
  await createWords(page, "apple = 苹果\nfriend = 朋友");
  await page.getByRole("button", { name: "稍后继续" }).click();
  const nav = page.getByRole("navigation", { name: "主导航" });
  const feed = nav.getByRole("link", { name: "刷词", exact: true });
  const known = page.getByRole("button", { name: "我会了", exact: true });
  const apple = page.getByRole("heading", { name: "apple", exact: true });
  const friend = page.getByRole("heading", { name: "friend", exact: true });

  await feed.click();
  await expect(apple).toBeVisible();
  const knownTip = known.getByText("我会了", { exact: true });
  await expect(knownTip).toBeHidden();
  if (await page.evaluate(() => matchMedia("(hover: hover)").matches)) {
    await known.hover();
  } else {
    await page.keyboard.press("Tab");
    await known.focus();
  }
  await expect(knownTip).toBeVisible();
  const tipBounds = (await knownTip.boundingBox())!;
  expect(tipBounds.y).toBeGreaterThan((await known.locator("svg").boundingBox())!.y);
  expect(tipBounds.y + tipBounds.height).toBeLessThan((await nav.boundingBox())!.y);
  await known.click();
  await expect(page.getByRole("status").filter({ hasText: "已标为会了" })).toBeVisible();
  await expect(friend).toBeVisible();
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect(apple).toBeVisible();

  await known.click();
  await page.reload();
  await expect(friend).toBeVisible();
  await known.click();
  await expect(page.getByText("这个单元的词都会了。")).toBeVisible();

  await nav.getByRole("link", { name: "我的", exact: true }).click();
  await page.getByRole("link", { name: "我会的词", exact: true }).click();
  await page.getByRole("button", { name: "apple 重新刷", exact: true }).click();
  await expect(page.getByRole("button", { name: "friend 重新刷", exact: true })).toBeVisible();
  await feed.click();
  await expect(apple).toBeVisible();
});


test("练习与探索的主次操作清晰，探索入口纵向排列", async ({ page }) => {
  await createWords(page);
  await page.getByRole("button", { name: "稍后继续" }).click();
  const nav = page.getByRole("navigation", { name: "主导航" });
  const actionStyle = (button: ReturnType<typeof page.getByRole>) =>
    button.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        height: element.getBoundingClientRect().height,
        fontSize: style.fontSize,
        radius: style.borderRadius,
        background: style.backgroundColor,
      };
    });

  await nav.getByRole("link", { name: "练习", exact: true }).click();
  await page.getByRole("button", { name: "单元练习", exact: true }).click();
  const start = page.getByRole("button", { name: "开始练习", exact: true });
  await expect(start).toBeVisible();
  const primary = await actionStyle(start);
  const secondary = await actionStyle(page.getByRole("button", { name: "练整个单元", exact: true }));
  expect(primary.height).toBe(44);
  expect(secondary.height).toBe(44);
  expect(primary.background).not.toBe(secondary.background);

  await nav.getByRole("link", { name: "探索", exact: true }).click();
  const camera = page.getByRole("button", { name: "打开相机", exact: true });
  const photo = page.getByRole("button", { name: "从相册选照片", exact: true });
  await expect(camera).toBeVisible();
  expect((await actionStyle(camera)).background).not.toBe((await actionStyle(photo)).background);
  const cameraBounds = (await camera.boundingBox())!;
  const photoBounds = (await photo.boundingBox())!;
  expect(cameraBounds.width).toBe(photoBounds.width);
  expect(cameraBounds.y + cameraBounds.height).toBeLessThan(photoBounds.y);
  await expect(page.getByText("拍一张照片，认识身边物品的英文。", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "示例场景" })).toBeInViewport({ ratio: 1 });
});


test("探索页直接打开早餐桌示例，热点可用且无需识图请求", async ({ page }) => {
  let recognitionRequests = 0;
  await page.route("**/api/explore", (route) => {
    recognitionRequests++;
    return route.abort();
  });
  await page.goto("/#mode/explore");
  await expect(page.getByRole("button", { name: /词库/ })).toHaveCount(0);
  const sample = page.getByRole("button", { name: /早餐桌/ });
  await sample.click();
  await expect(page.getByRole("heading", { name: "早餐桌" })).toBeFocused();
  const photo = page.getByRole("img", { name: "早餐桌上的水果和餐具" });
  await expect(photo).toHaveJSProperty("naturalWidth", 900);
  await page.getByRole("button", { name: "cup", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "cup", exact: true })).toBeVisible();
  await expect(page.getByText("杯子", { exact: true })).toBeVisible();
  const results = page.getByRole("region", { name: "识词结果" });
  const add = results.getByRole("button", { name: "加入词表", exact: true });
  await add.click();
  await expect(results.getByRole("status")).toHaveText("cup 已加入词表");
  await expect(add).toHaveCount(0);
  await results.getByRole("button", { name: "apple", exact: true }).click();
  await expect(add).toBeEnabled();
  await add.click();
  await expect(results.getByRole("status")).toHaveText("apple 已加入词表");
  await results.getByRole("button", { name: "plate", exact: true }).click();
  await expect(add).toBeEnabled();
  await page.getByRole("button", { name: "返回探索" }).click();
  await expect(sample).toBeFocused();
  expect(recognitionRequests).toBe(0);
});


test("首次进入 App 默认打开刷词并选中漫画", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/#mode\/feed$/);
  await expect.poll(() => page.evaluate(() => {
    const root = document.scrollingElement!;
    return root.scrollHeight - root.clientHeight;
  })).toBe(0);
  const stage = page.getByLabel("刷词内容，按方向键切换");
  const progress = page.getByLabel("单元浏览进度");
  const initial = await progress.getAttribute("value");
  if (await page.evaluate(() => matchMedia("(pointer: coarse)").matches)) {
    await stage.evaluate((element) => {
      const touchAt = (clientY: number) =>
        new Touch({ identifier: 1, target: element, clientX: 180, clientY });
      element.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [touchAt(500)] }));
      element.dispatchEvent(new TouchEvent("touchend", { bubbles: true, changedTouches: [touchAt(400)] }));
    });
  } else {
    await stage.hover();
    await page.mouse.wheel(0, 100);
  }
  await expect(progress).toHaveAttribute("value", String(Number(initial) + 1));
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const details = page.getByRole("button", { name: "词卡详情", exact: true });
  if (await page.evaluate(() => matchMedia("(hover: hover)").matches)) {
    await details.hover();
  } else {
    await page.keyboard.press("Tab");
    await details.focus();
  }
  await expect(details.getByText("详情", { exact: true })).toBeVisible();
  await details.click();
  await expect(page.locator("dialog.feed-dialog")).toBeVisible();
  await page.getByRole("button", { name: "关闭词卡详情" }).click();
  await page.getByRole("button", { name: "刷词外观", exact: true }).click();
  await expect(page.getByRole("button", { name: "漫画", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("刷词外观保留当前词，插画按单元轮换，背景固定", async ({ page }) => {
  const words = ["apple", "friend", "happy", "cat", "dog", "sun", "moon", "school"];
  await createWords(page, words.map((word, i) => `${word} = 测试${i + 1}`).join("\n"));
  await page.getByRole("button", { name: "稍后继续" }).click();
  await page.getByRole("link", { name: "刷词", exact: true }).click();
  const stage = page.getByLabel("刷词内容，按方向键切换");
  const heading = (name: string) => page.getByRole("heading", { name, exact: true });
  const image = page.locator(".feed-illustration-art img").first();
  await stage.focus();
  const seen = new Set<string | null>();
  for (const word of words.slice(0, 6)) {
    await expect(heading(word)).toBeVisible();
    await expect(image).toHaveAttribute("src", /\/feed\/comic\//);
    seen.add(await image.getAttribute("src"));
    await stage.press("ArrowDown");
  }
  expect(seen.size).toBe(6);
  await expect(heading("moon")).toBeVisible();
  expect(seen.has(await image.getAttribute("src"))).toBe(true);

  await stage.press("ArrowDown");
  await expect(heading("school")).toBeVisible();
  await expect(page.locator(".feed-illustration-word")).toHaveAttribute("src", "/feed/atlas/school.webp");
  const fillsFeed = await page.locator(".feed-illustration-art").evaluate((art) => {
    const artwork = art.getBoundingClientRect();
    const stage = art.parentElement!.getBoundingClientRect();
    return artwork.width === stage.width && artwork.height === stage.height;
  });
  expect(fillsFeed).toBe(true);
  const atlasImage = page.locator(".feed-illustration-art[data-atlas='true'] .feed-illustration-word");
  await expect(atlasImage).toHaveCSS("object-fit", "contain");
  const atlasFitsWidth = await atlasImage.evaluate((image) => {
    const frame = image.getBoundingClientRect();
    return frame.height <= frame.width + 1;
  });
  expect(atlasFitsWidth).toBe(true);

  await page.getByRole("button", { name: "刷词外观", exact: true }).click();
  await expect(page.getByRole("button", { name: "漫画", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("group", { name: "背景场景" })).toBeHidden();
  await page.getByRole("button", { name: "沉浸背景", exact: true }).click();
  await page.getByRole("button", { name: "壁炉书房", exact: true }).click();
  await page.getByRole("button", { name: "应用外观", exact: true }).click();
  await expect(heading("school")).toBeVisible();
  await expect(page.locator(".feed-ambient")).toHaveAttribute("data-scene", "ember-room");
  await stage.press("ArrowUp");
  await expect(heading("moon")).toBeVisible();
  await page.reload();
  await expect(heading("moon")).toBeVisible();
  await expect(page.locator(".feed-ambient")).toHaveAttribute("data-scene", "ember-room");

  await page.getByRole("button", { name: "刷词外观", exact: true }).click();
  await page.getByRole("button", { name: "漫画", exact: true }).click();
  await page.getByRole("button", { name: "应用外观", exact: true }).click();
  await expect(heading("moon")).toBeVisible();
  await expect(image).toHaveAttribute("src", /\/feed\/comic\//);
});

test("已选过的旧版刷词背景继续生效", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("wordtide:ambient-scene", "snow-cabin"));
  await page.goto("/#mode/feed");
  await expect(page.locator(".feed-ambient")).toHaveAttribute("data-scene", "snow-cabin");
});
