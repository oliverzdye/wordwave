import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("失效链接可回到练习，错误地址不会留下未选中的主导航", async ({ page }) => {
  await page.goto("/#practice");
  await expect(
    page.getByRole("heading", { name: "还没有进行中的练习" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "返回练习" }).click();
  await expect(page.getByRole("heading", { name: "今天的练习" })).toBeVisible();
  await page.goto("/#books/retired");
  await expect(
    page.getByRole("heading", { name: "暂时打不开这个词库" }),
  ).toBeVisible();
  await page.goto("/#no-such-page");
  await expect(page).toHaveURL(/#today$/);
  await expect(page.locator('nav [aria-current="page"]')).toHaveText("练习");
});

test("词库无结果时可清除筛选，返回列表和关闭弹窗后焦点归位", async ({
  page,
}) => {
  await page.goto("/#mode/feed");
  const open = page.getByRole("button", { name: "更换词库或单元" });
  await open.focus();
  await open.press("Enter");
  const picker = page.getByRole("dialog");
  const search = picker.getByRole("searchbox");
  await search.fill("no-such-book-zzz");
  await picker.getByRole("button", { name: "清除筛选" }).click();
  await expect(search).toHaveValue("");
  const book = picker.getByRole("button", { name: "三年级上册", exact: true });
  await book.click();
  await picker.getByRole("button", { name: "返回词库列表" }).click();
  await expect(book).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
});

test("两个学员使用同一本教材时，收藏、已会和当前词彼此独立", async ({
  page,
}) => {
  const students = [
    { id: 11, nickName: "小雨" },
    { id: 22, nickName: "小树" },
  ];
  await page.addInitScript(() =>
    localStorage.setItem("wordtide:parent-token", "learner-test"),
  );
  const requests: string[] = [];
  await page.route(
    "https://api.qa.sparkenglish.com/parent/**",
    async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/queryWordStudySituation"))
        requests.push(url.searchParams.get("studentId")!);
      const data = url.pathname.endsWith("/user/info")
        ? { id: 888, nickName: "测试家长", studentInfos: students }
        : url.pathname.endsWith("/student/all/info")
          ? students
          : [];
      await route.fulfill({ json: { code: 0, data } });
    },
  );
  await page.route("https://api.qa.pollyapi.cn/lms/**", (r) =>
    r.fulfill({ json: { code: 0, data: [] } }),
  );
  const change = async (name: string) => {
    await page.goto("/#account/students");
    await page
      .getByRole("button", { name: new RegExp(name) })
      .first()
      .click();
    await page
      .getByRole("button", { name: "以 " + name + " 的身份开始学习" })
      .click();
    await page.getByRole("link", { name: "刷词", exact: true }).click();
  };
  await page.goto("/#mode/feed");
  const current = page.locator(".feed-card h1");
  const bookmark = page.getByRole("button", { name: "收藏", exact: true });
  await expect(current).toHaveText("school");
  await bookmark.click();
  await expect(bookmark).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "我会了", exact: true }).click();
  await expect(current).toHaveText("brother");
  await change("小树");
  await expect(current).toHaveText("school");
  await expect(bookmark).toHaveAttribute("aria-pressed", "false");
  await change("小雨");
  await expect(current).toHaveText("brother");
  await page.getByRole("link", { name: "我的", exact: true }).click();
  await expect(page.getByRole("link", { name: /单词收藏/ })).toContainText(
    "1 个词",
  );
  expect(requests).toEqual(["11", "22", "11"]);
});
