import { expect, type Page } from "@playwright/test";
export async function openBooks(page: Page, title = "浏览器验收词表", unit?: string) {
  await page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "刷词", exact: true }).click();
  await page.getByRole("button", { name: "更换词库或单元", exact: true }).click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("button", { name: title, exact: true }).click();
  if (unit) await picker.getByRole("button", { name: unit, exact: true }).click();
  await expect(picker).toBeHidden();
  await page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "练习", exact: true }).click();
  await page.getByRole("button", { name: "单元练习" }).click();
}
export async function createWords(
  page: Page,
  words = "apple = 苹果\nfriend = 朋友\nhappy = 高兴的",
  wholeUnit = false,
) {
  await page.goto("/#today");
  await expect(page.getByRole("heading", { name: "今天的练习" })).toBeVisible();
  await page.evaluate(
    async ({ title, text }) => {
      const id = "custom:e2e-" + crypto.randomUUID();
      const entries = text
        .trim()
        .split(/\n/)
        .filter((line) => line.trim())
        .map((line, index) => {
          const [english, chinese] = line
            .split(/\s*[=|\t]\s*/)
            .map((part) => part.trim());
          return {
            id: id + ":" + crypto.randomUUID(),
            bookId: null,
            unitId: "unit-1",
            order: index + 1,
            english,
            chinese,
            acceptedAnswers: [],
            casePolicy: /^[A-Z]/.test(english) ? "exact" : "insensitive",
            kind: english.includes(" ") ? "phrase" : "word",
            source: { url: "用户自建词表", page: null },
            audit: "draft",
          };
        });
      const lexicon = {
        schemaVersion: 1,
        id,
        origin: "custom",
        contentVersion: "1",
        title,
        book: null,
        units: [{ id: "unit-1", title: "我的单词", order: 1 }],
        entries,
      };
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("wordtide-v1");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction("lexicons", "readwrite");
          tx.objectStore("lexicons").put(lexicon, lexicon.id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    },
    { title: "浏览器验收词表", text: words },
  );
  await page.reload();
  await expect(page.getByRole("heading", { name: "今天的练习" })).toBeVisible();
  await openBooks(page);
  await page
    .getByRole("button", {
      name: wholeUnit ? "练整个单元" : "开始练习",
      exact: true,
    })
    .click();
  await expect(page.getByLabel("输入英文")).toBeVisible();
}
