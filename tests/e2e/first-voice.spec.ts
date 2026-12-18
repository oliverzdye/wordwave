import { test, expect } from "@playwright/test";

for (const blocked of [false, true]) {
  test(blocked ? "首播被拦截时点卡片恢复" : "首卡自动读一次，后台恢复重读当前卡", async ({ page }) => {
    await page.addInitScript((blocked) => {
      const calls: string[] = [];
      Object.assign(window, { calls });
      HTMLMediaElement.prototype.canPlayType = () => "probably";
      HTMLMediaElement.prototype.play = async function () {
        calls.push(new URL(this.src).pathname.split("/").pop()!);
        if (blocked && calls.length === 1)
          throw new DOMException("Tap required", "NotAllowedError");
      };
    }, blocked);
    await page.goto("/");
    await expect(page.locator(".feed-card h1")).toHaveText("school");
    const calls = () => page.evaluate(() => Reflect.get(window, "calls"));
    expect(await calls()).toEqual(["0.mp3"]);
    if (blocked) {
      await expect(page.getByText("点一下听发音")).toBeVisible();
      await page.locator(".feed-card h1").click();
      await expect(page.getByText("点一下听发音")).toBeHidden();
      expect(await calls()).toEqual(["0.mp3", "0.mp3"]);
    }
    await page.locator(".feed-stage").press("ArrowDown");
    await expect(page.locator(".feed-card h1")).toHaveText("brother");
    await page.evaluate(() => {
      for (const hidden of [true, false, false]) {
        Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
        document.dispatchEvent(new Event("visibilitychange"));
      }
    });
    expect(await calls()).toEqual([
      "0.mp3", ...(blocked ? ["0.mp3"] : []), "1.mp3", "1.mp3",
    ]);
  });
}
