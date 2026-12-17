import type { Page } from "@playwright/test";

/** Headless CI has no installed voice: exercise the browser API contract. */
export async function mockBrowserSpeech(page: Page) {
  await page.addInitScript(() => {
    class Utterance {
      text: string;
      onstart?: () => void;
      constructor(text: string) {
        this.text = text;
      }
    }
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: Utterance,
    });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        cancel() {},
        speak(utterance: Utterance) {
          queueMicrotask(() => utterance.onstart?.());
        },
      },
    });
  });
}
