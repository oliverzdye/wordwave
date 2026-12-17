import { afterEach, expect, it, vi } from "vitest";
import { playWord, stopWordAudio } from "../../src/learning/word-audio";

afterEach(() => {
  stopWordAudio();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("prepared words use browser speech without downloading audio", async () => {
  const audio = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockResolvedValue();
  class Utterance {
    onstart?: () => void;
    constructor(public text: string) {}
  }
  const speak = vi.fn((u: Utterance) => queueMicrotask(() => u.onstart?.()));
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
  vi.stubGlobal("speechSynthesis", { cancel() {}, speak });
  expect(await playWord("apple")).toBe(true);
  expect(speak).toHaveBeenCalledOnce();
  expect(audio).not.toHaveBeenCalled();
});
it("a device voice must actually start before it counts as heard", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(
    new Error("missing audio"),
  );
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  class Utterance {
    onerror?: () => void;
    onstart?: () => void;
    constructor(public text: string) {}
  }
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
  vi.stubGlobal("speechSynthesis", {
    cancel() {},
    speak(u: Utterance) {
      queueMicrotask(() => u.onerror?.());
    },
  });
  expect(await playWord("apple")).toBe(false);
});
it("cancelled speech never counts as heard when its start arrives late", async () => {
  let utterance: { onstart?: () => void } | undefined;
  class Utterance {
    onstart?: () => void;
    constructor(public text: string) {}
  }
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
  vi.stubGlobal("speechSynthesis", {
    cancel() {},
    speak(u: Utterance) {
      utterance = u;
    },
  });
  const pending = playWord("apple");
  stopWordAudio();
  utterance?.onstart?.();
  expect(await pending).toBe(false);
});
