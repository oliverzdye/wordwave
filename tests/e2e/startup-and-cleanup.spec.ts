import { test, expect } from "@playwright/test";
import { emptySnapshot } from "../../src/storage/types";
import { createWords } from "./helpers";
import { mockBrowserSpeech } from "./speech";

test("旧标签页阻塞升级时给出操作提示，关闭后保留设置进入练习本", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name !== "chrome-desktop",
    "数据库跨标签升级使用 Chrome 验收",
  );
  const holder = await context.newPage();
  await holder.goto("/manifest.webmanifest");
  await holder.evaluate(
    async (preferences) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("wordtide-v1", 3);
        request.onupgradeneeded = () => {
          for (const name of [
            "attempts",
            "sessions",
            "lexicons",
            "settings",
            "plans",
            "history",
            "rewards",
          ])
            request.result.createObjectStore(name);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const tx = db.transaction("settings", "readwrite");
      tx.objectStore("settings").put(preferences, "preferences");
      await new Promise<void>((resolve) => {
        tx.oncomplete = () => resolve();
      });
      (window as unknown as { legacy: IDBDatabase }).legacy = db;
    },
    { ...emptySnapshot().preferences, selectedGrade: 4 },
  );
  await page.goto("/#progress");
  await expect(page.getByRole("status")).toContainText(
    "请关闭其他标签页",
  );
  await holder.close();
  await page.getByRole("button", { name: "重新打开" }).click();
  await expect(page.getByRole("heading", { name: "我的", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "刷词", exact: true }).click();
  await page.getByRole("button", { name: "更换词库或单元", exact: true }).click();
  await expect(page.getByRole("button", { name: "四年级上册", exact: true })).toBeVisible();
});

test("清理遗留音频缓存，保留应用文件与学习记录，朗读不下载录音", async ({
  page,
}) => {
  await mockBrowserSpeech(page);
  const audioRequests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/audio/en-gb/")) audioRequests.push(r.url());
  });
  await createWords(page, "apple = 苹果");
  await page.getByLabel("输入英文").fill("apple");
  await page.getByRole("button", { name: "检查拼写" }).click();
  await page.evaluate(async () => {
    const audio = await caches.open("wordtide-word-audio-v1");
    await audio.put("/audio/en-gb/apple.m4a", new Response("obsolete"));
    const legacy = await caches.open("workbox-precache-legacy-test");
    await legacy.put(
      "/audio/en-gb/apple.m4a?__WB_REVISION__=old",
      new Response("obsolete"),
    );
    await legacy.put("/keep-app.js", new Response("keep"));
  });
  await page.reload();
  await expect(page.getByLabel("音节记忆", { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const names = await caches.keys();
        const legacy = await caches.open("workbox-precache-legacy-test");
        return {
          audioExists: names.includes("wordtide-word-audio-v1"),
          keys: (await legacy.keys()).map((r) => new URL(r.url).pathname),
        };
      }),
    )
    .toEqual({ audioExists: false, keys: ["/keep-app.js"] });
  await expect(page.getByRole("button", { name: "慢速听" })).toHaveCount(0);
  await page.getByRole("button", { name: "朗读正确答案" }).click();
  await expect(
    page.getByRole("button", { name: "朗读正确答案" }),
  ).toBeEnabled();
  expect(audioRequests).toEqual([]);
  const attempts = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open("wordtide-v1");
      r.onsuccess = () => resolve(r.result);
    });
    const result = await new Promise<number>((resolve) => {
      const r = db.transaction("attempts").objectStore("attempts").count();
      r.onsuccess = () => resolve(r.result);
    });
    db.close();
    return result;
  });
  expect(attempts).toBe(1);
});
