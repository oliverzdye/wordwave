function speechApi() {
  const synthesis = globalThis.speechSynthesis;
  const Utterance = globalThis.SpeechSynthesisUtterance;
  if (
    typeof synthesis === "undefined" ||
    typeof synthesis.cancel !== "function" ||
    typeof synthesis.speak !== "function" ||
    typeof Utterance !== "function"
  )
    return;
  return { synthesis, Utterance };
}

export function canSpeakEnglish() {
  return speechApi() !== undefined;
}

export function speakEnglish(text: string) {
  const api = speechApi();
  if (!api) return false;
  try {
    api.synthesis.cancel();
    const utterance = new api.Utterance(text);
    utterance.lang = "en-US";
    utterance.rate = 0.9;
    api.synthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
