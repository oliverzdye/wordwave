import { afterEach, expect, it, vi } from "vitest";
import { playWord, stopWordAudio } from "../../src/learning/word-audio";

afterEach(() => {
  stopWordAudio();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("uses device speech if MP3 playback is unavailable", async () => {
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

it("uses a recorded clip instead of system speech, even for the first card", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockReturnValue("probably");
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  const speak = vi.fn();
  vi.stubGlobal("speechSynthesis", { cancel() {}, speak });
  expect(await playWord("school")).toBe(true);
  expect((play.mock.instances[0] as HTMLMediaElement).src).toMatch(/voice\/heart1\/0\.mp3$/);
  expect(speak).not.toHaveBeenCalled();
});

it("reports an autoplay block, then retries the recording in a gesture", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockReturnValue("probably");
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  const play = vi.spyOn(HTMLMediaElement.prototype, "play")
    .mockRejectedValueOnce(new DOMException("gesture needed", "NotAllowedError"))
    .mockResolvedValue();
  const speak = vi.fn();
  vi.stubGlobal("speechSynthesis", { cancel() {}, speak });
  vi.stubGlobal("SpeechSynthesisUtterance", class {});
  expect(await playWord("school")).toBe(false);
  expect(await playWord("school")).toBe(true);
  expect(play.mock.instances[0]).toBe(play.mock.instances[1]);
  expect(speak).not.toHaveBeenCalled();
});

it("cancels a slow recording when a different card replaces it", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockReturnValue("probably");
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  let start!: () => void;
  vi.spyOn(HTMLMediaElement.prototype, "play")
    .mockImplementationOnce(() => new Promise<void>((resolve) => { start = resolve; }))
    .mockResolvedValue();
  const first = playWord("school");
  const second = playWord("brother");
  start();
  expect(await first).toBe(false);
  expect(await second).toBe(true);
});
