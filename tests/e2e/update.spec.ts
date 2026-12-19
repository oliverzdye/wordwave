import { test, expect } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { createWords, openBooks } from "./helpers";
import { mockBrowserSpeech } from "./speech";

async function trackReloads(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      "acceptance-loads",
      String(Number(sessionStorage.getItem("acceptance-loads") ?? 0) + 1),
    );
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      sessionStorage.setItem(
        "acceptance-controller-changes",
        String(
          Number(sessionStorage.getItem("acceptance-controller-changes") ?? 0) +
            1,
        ),
      );
    });
  });
}

test("后台自动接管新版，练习不被刷新，离开后自动刷新并保留输入", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "chrome-desktop",
    "自动更新在隔离的 Chromium 流程验收",
  );
  await trackReloads(page);
  await createWords(page);
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (await navigator.serviceWorker.getRegistration())?.active?.state ===
          "activated",
      ),
    )
    .toBe(true);
  await page.reload();
  await page.getByLabel("输入英文").fill("app");
  const loads = await page.evaluate(() =>
    Number(sessionStorage.getItem("acceptance-loads")),
  );
  const changes = await page.evaluate(() =>
    Number(sessionStorage.getItem("acceptance-controller-changes")),
  );
  const original = await readFile("dist/sw.js", "utf8");
  try {
    await writeFile(
      "dist/sw.js",
      original + "\n// acceptance-auto-update-" + Date.now(),
    );
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())?.update();
    });
    await expect
      .poll(() =>
        page.evaluate(() =>
          Number(sessionStorage.getItem("acceptance-controller-changes")),
        ),
      )
      .toBeGreaterThan(changes);
    expect(
      await page.evaluate(() =>
        Number(sessionStorage.getItem("acceptance-loads")),
      ),
    ).toBe(loads);
    await expect(page.getByLabel("输入英文")).toHaveValue("app");
    await expect(
      page.getByRole("button", { name: "更新应用", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText(/新版已准备好|正在保存进度/)).toHaveCount(0);
    const reloaded = page.waitForEvent("domcontentloaded");
    await page.getByRole("button", { name: "稍后继续", exact: true }).click();
    await reloaded;
    expect(
      await page.evaluate(() =>
        Number(sessionStorage.getItem("acceptance-loads")),
      ),
    ).toBe(loads + 1);
    await expect(
      page.getByRole("heading", { name: "今天的练习" }),
    ).toBeVisible();
    await page.evaluate(() => {
      location.hash = "practice";
    });
    await expect(page.getByLabel("输入英文")).toHaveValue("app");
    await expect(
      page.getByRole("heading", { name: "苹果", exact: true }),
    ).toBeVisible();
  } finally {
    await writeFile("dist/sw.js", original);
  }
});
