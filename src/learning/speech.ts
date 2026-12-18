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

// Voice names vary across iOS, Android and desktop. Prefer installed voices
// so a connection is not required, and use the selected voice's own accent.
const femaleEnglish = /\b(samantha|ava|allison|susan|serena|karen|moira|victoria|zira|aria|jenny|sonia|tessa|fiona|veena|female)\b/i;

export function englishUtterance(text: string, fallbackLang: string) {
  const utterance = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices?.() ?? [];
  const matches = voices.filter(
    (voice) =>
      /^en[-_]/i.test(voice.lang) &&
      femaleEnglish.test(voice.name + " " + voice.voiceURI),
  );
  const voice =
    matches.find((v) => v.localService && /\b(ava|samantha)\b/i.test(v.name)) ??
    matches.find((v) => v.localService) ??
    (navigator.onLine ? matches[0] : undefined);
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang.replace("_", "-") ?? fallbackLang;
  utterance.rate = 0.9;
  utterance.pitch = 1.08;
  return utterance;
}

export function speakEnglish(text: string) {
  const api = speechApi();
  if (!api) return false;
  try {
    api.synthesis.cancel();
    api.synthesis.speak(englishUtterance(text, "en-US"));
    return true;
  } catch {
    return false;
  }
}
