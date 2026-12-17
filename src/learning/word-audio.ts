import { canSpeakEnglish } from "./speech";

let generation = 0;
let cancelPending: (() => void) | undefined;
export function stopWordAudio() {
  generation++;
  cancelPending?.();
  cancelPending = undefined;
  globalThis.speechSynthesis?.cancel();
}
export function canPlayWord(_word: string) {
  return canSpeakEnglish();
}
function playDeviceVoice(word: string, request: number): Promise<boolean> {
  if (!canSpeakEnglish() || request !== generation)
    return Promise.resolve(false);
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
    const timer = setTimeout(cancel, 4000);
    cancelPending = cancel;
    try {
      const utterance = new SpeechSynthesisUtterance(word);
      utterance.lang = "en-GB";
      utterance.rate = 0.9;
      utterance.onstart = () => finish(true);
      utterance.onerror = () => finish(false);
      speechSynthesis.speak(utterance);
    } catch {
      finish(false);
    }
  });
}
export function playWord(word: string): Promise<boolean> {
  stopWordAudio();
  return playDeviceVoice(word, generation);
}
