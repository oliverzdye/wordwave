import {
  deviceSpeech,
  getAccent,
  canSpeakEnglish,
  englishUtterance,
} from "./speech";
import { playRecording, recordingUrl, stopRecording } from "./recordings";

let generation = 0;
let cancelPending: (() => void) | undefined;
export function stopWordAudio() {
  generation++;
  stopRecording();
  cancelPending?.();
  cancelPending = undefined;
  deviceSpeech?.stop();
  globalThis.speechSynthesis?.cancel();
}
export function canPlayWord(word: string, audioUrl?: string) {
  return (
    (!!audioUrl && typeof Audio === "function") ||
    (getAccent() === "US" && !!recordingUrl(word)) ||
    canSpeakEnglish()
  );
}
function playDeviceVoice(
  word: string,
  request: number,
  waitForEnd: boolean,
): Promise<boolean> {
  if (!canSpeakEnglish() || request !== generation)
    return Promise.resolve(false);
  if (deviceSpeech)
    return Promise.resolve(deviceSpeech.speak(word, getAccent()));
  return new Promise((resolve) => {
    let settled = false;
    const finish = (started: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (cancelPending === cancel) cancelPending = undefined;
      resolve(started && request === generation);
    };
    const cancel = () => finish(false);
    let timer = setTimeout(cancel, waitForEnd ? 2000 : 4000);
    cancelPending = cancel;
    try {
      const utterance = englishUtterance(
        word,
        getAccent() === "UK" ? "en-GB" : "en-US",
      );
      utterance.onstart = () => {
        if (settled) return;
        if (!waitForEnd) return finish(true);
        clearTimeout(timer);
        timer = setTimeout(cancel, Math.max(3500, word.length * 160));
      };
      if (waitForEnd) utterance.onend = () => finish(true);
      utterance.onerror = () => finish(false);
      speechSynthesis.speak(utterance);
    } catch {
      finish(false);
    }
  });
}
export async function playWord(
  word: string,
  option?: string | boolean,
  waitForEnd = option === true,
): Promise<boolean> {
  const audioUrl = typeof option === "string" ? option : undefined;
  stopWordAudio();
  const request = generation;
  if (audioUrl && typeof Audio === "function") {
    // Course clips share the player and its cancellation and completion rules.
    const result = await playRecording(audioUrl, waitForEnd);
    if (request !== generation) return false;
    if (result !== "failed") return result === "played";
  }
  const src = getAccent() === "US" && recordingUrl(word);
  if (src) {
    const result = await playRecording(src, waitForEnd);
    if (request !== generation) return false;
    if (result !== "failed") return result === "played";
  }
  // Custom words, sentences and uncached clips when offline.
  return playDeviceVoice(word, request, waitForEnd);
}
