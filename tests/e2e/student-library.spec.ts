import { expect, test } from "@playwright/test";

// Keep the mocked parent and course APIs under Playwright's control on reload.
// Service-worker activation and offline use have their own integration tests.
test.use({ serviceWorkers: "block" });

test("student courses use the selected learner and share the word feed and practice scope", async ({
  page,
}) => {
  const students = [
    { id: 11, nickName: "小雨" },
    { id: 22, nickName: "小树" },
  ];
  await page.addInitScript(() =>
    localStorage.setItem("wordtide:parent-token", "test-parent-token"),
  );
  await page.route(
    "https://api.qa.sparkenglish.com/parent/**",
    async (route) => {
      const path = new URL(route.request().url()).pathname;
      let data: unknown = null;
      if (path.endsWith("/user/info"))
        data = { id: 500, nickName: "练习账号", studentInfos: students };
      else if (path.endsWith("/student/all/info")) data = students;
      else if (path.endsWith("/queryWordStudySituation"))
        data = [{ wordId: 1, word: "wood", wordCn: "木头", studyStatus: 0 }];
      await route.fulfill({ json: { code: 0, data } });
    },
  );
  const requests: string[] = [];
  await page.route(
    "https://api.qa.pollyapi.cn/lms/learner_index/course_list",
    async (route) => {
      expect(route.request().headers()["user-token"]).toBe("test-parent-token");
      expect(route.request().headers()["access-student-id"]).toBe("22");
      requests.push("22:/lms/learner_index/course_list");
      await route.fulfill({
        json: {
          code: 0,
          data: {
            courseList: [
              { courseCode: "S1 A", courseName: "旅途课", levelName: "S1" },
            ],
          },
        },
      });
    },
  );
  let failLesson = true;
  await page.route(
    "https://api.qa.pollyapi.cn/lms/learner/words/**",
    async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const student = req.headers()["access-student-id"];
      expect(req.headers()["user-token"]).toBe("test-parent-token");
      expect(student).toMatch(/^(11|22)$/);
      requests.push(student + ":" + url.pathname);
      let data;
      if (url.pathname.endsWith("/course")) {
        if (student === "22") {
          await route.fulfill({ status: 500, json: { code: 500 } });
          return;
        }
        data = [
          {
            courseCode: "S1 A",
            courseName: "自然课",
            courseLevelName: "S1",
            sort: 1,
          },
        ];
      } else if (url.pathname.endsWith("/course/structure")) {
        expect(url.searchParams.get("courseCode")).toBe("S1 A");
        data = [
          {
            unitCode: "unit 1",
            unitName: "户外",
            lessons: [{ lessonCode: "a+b" }],
          },
        ];
      } else {
        expect(url.searchParams.get("lessonCode")).toBe("a+b");
        if (failLesson) {
          failLesson = false;
          await route.fulfill({
            status: 503,
            json: { message: "internal debug" },
          });
          return;
        }
        data = [
          {
            id: 97,
            name: "fern",
            cnName: "蕨类植物",
            sentenceVo: {
              sentence: "A fern grows here.",
              sentenceCn: "这里长着一株蕨类。",
            },
          },
        ];
      }
      await route.fulfill({ json: { code: 0, status: "OK", data } });
    },
  );

  await page.goto("/#feed");
  await page.getByRole("button", { name: "更换词库或单元" }).click();
  const picker = page.getByRole("dialog", { name: "选择词库" });
  await picker.getByRole("button", { name: "学生端", exact: true }).click();
  await expect(
    picker.getByRole("button", { name: "自然课 · S1" }),
  ).toBeVisible();
  expect(requests).toEqual(["11:/lms/learner/words/course"]);
  await picker.getByRole("button", { name: "自然课 · S1" }).click();
  const units = page.getByRole("dialog", { name: "选择单元" });
  await expect(
    units.getByText("这门课程的词条暂时取不到，请稍后重试。"),
  ).toBeVisible();
  await expect(units.getByText("internal debug")).toHaveCount(0);
  await units.getByRole("button", { name: "重试" }).click();
  await units.getByRole("button", { name: "户外", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "fern", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "词卡详情", exact: true }).click();
  await expect(page.getByText("这里长着一株蕨类。")).toBeVisible();
  await page.getByRole("button", { name: "关闭词卡详情" }).click();

  await page.reload();
  await expect(
    page.getByRole("heading", { name: "fern", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "练习", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "更换练习词库或单元" }),
  ).toContainText("自然课 · S1");

  await page.getByRole("button", { name: "开始今天的练习" }).click();
  await expect(page.getByLabel("输入英文")).toBeVisible();
  await expect(page.getByText("蕨类植物", { exact: true })).toBeVisible();

  await page.goto("/#account/students");
  await page.getByRole("button", { name: /小树/ }).click();
  await page.getByRole("button", { name: "以 小树 的身份开始学习" }).click();
  await page.getByRole("link", { name: "刷词", exact: true }).click();
  await page.getByRole("button", { name: "更换词库或单元" }).click();
  await expect(
    picker.getByRole("button", { name: "旅途课 · S1" }),
  ).toBeVisible();
  await expect(picker.getByRole("button", { name: "自然课 · S1" })).toHaveCount(
    0,
  );
  expect(requests).toContain("22:/lms/learner/words/course");
  expect(requests).toContain("22:/lms/learner_index/course_list");
});
