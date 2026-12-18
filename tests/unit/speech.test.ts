import { afterEach, describe, expect, it, vi } from "vitest";
import { canSpeakEnglish, speakEnglish } from "../../src/learning/speech";

afterEach(() => vi.unstubAllGlobals());

describe("browser English speech", () => {
  it("reports unsupported when either speech API is missing", () => {
    vi.stubGlobal("speechSynthesis", undefined);
    vi.stubGlobal("SpeechSynthesisUtterance", undefined);
    expect(canSpeakEnglish()).toBe(false);

    const speechSynthesis = { cancel: vi.fn(), speak: vi.fn() };
    vi.stubGlobal("speechSynthesis", speechSynthesis);
    expect(canSpeakEnglish()).toBe(false);
  });

  it("cancels queued speech and speaks an English word with stable settings", () => {
    class FakeUtterance {
      text: string;
      lang = "";
      rate = 1;
      constructor(text: string) {
        this.text = text;
      }
    }
    const speechSynthesis = { cancel: vi.fn(), speak: vi.fn() };
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    vi.stubGlobal("speechSynthesis", speechSynthesis);

    expect(speakEnglish("apple")).toBe(true);
    expect(speechSynthesis.cancel).toHaveBeenCalledOnce();
    const utterance = speechSynthesis.speak.mock.calls[0][0] as FakeUtterance;
    expect(utterance.text).toBe("apple");
    expect(utterance.lang).toBe("en-US");
    expect(utterance.rate).toBe(0.9);
  });

  it("returns false instead of throwing when playback fails", () => {
    class FakeUtterance {
      constructor(public text: string) {}
    }
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    vi.stubGlobal("speechSynthesis", {
      cancel: vi.fn(),
      speak: vi.fn(() => {
        throw new Error("speech blocked");
      }),
    });

    expect(() => speakEnglish("apple")).not.toThrow();
    expect(speakEnglish("apple")).toBe(false);
  });
});

it("prefers an installed English female voice and uses her own locale", () => {
  const samantha = { name: "Samantha", lang: "en_US", localService: true };
  const speak = vi.fn();
  vi.stubGlobal("SpeechSynthesisUtterance", class {});
  vi.stubGlobal("speechSynthesis", {
    cancel() {},
    speak,
    getVoices: () => [
      { name: "Siri (Male)", lang: "en-US", localService: true },
      { name: "Ava", lang: "fr-FR", localService: true },
      { name: "Google UK English Female", lang: "en-GB", localService: false },
      samantha,
    ],
  });
  expect(speakEnglish("hello")).toBe(true);
  expect(speak.mock.calls[0][0]).toMatchObject({
    voice: samantha, lang: "en-US", rate: 0.9, pitch: 1.08,
  });
});
