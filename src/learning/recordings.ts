import { activeAudioContext } from "./success-sound";
import words from "./voice-words.json";

const index = new Map(words.map((word, i) => [word, i]));
let player: HTMLAudioElement | undefined;
let cancel: (() => void) | undefined;
let source: AudioBufferSourceNode | undefined;

// Reuse the same media element across cards so permission granted on a tap
// also applies when advancing without a gesture (e.g. after spelling).
export function recordingUrl(word: string) {
  const id = index.get(word.trim());
  if (id === undefined || typeof Audio === "undefined") return;
  player ??= new Audio();
  if (player.canPlayType("audio/mpeg")) return `./voice/heart1/${id}.mp3`;
}

export function preloadWord(word?: string) {
  const src = word && recordingUrl(word);
  if (!src) return;
  void fetch(src, { cache: "force-cache" })
    .then((response) => response.arrayBuffer())
    .catch(() => {});
}

export function stopRecording() {
  cancel?.();
  source?.stop();
  source = undefined;
  if (player && !player.paused) player.pause();
}

type Result = "played" | "blocked" | "failed" | "cancelled";

export function playRecording(src: string, waitForEnd: boolean): Promise<Result> {
  const audio = (player ??= new Audio());
  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout>;
    const finish = (result: Result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.onended = audio.onerror = null;
      cancel = undefined;
      if (result !== "played") audio.pause();
      resolve(result);
    };
    cancel = () => finish("cancelled");
    // A delayed spelling reward or a foreground resume may lose permission
    // on the media element while the audio context from a tap is still active.
    const retryInContext = async () => {
      if (settled) return;
      const context = activeAudioContext();
      if (!context) return finish("blocked");
      try {
        const response = await fetch(src, { cache: "force-cache" });
        if (!response.ok) return finish("failed");
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        if (settled) return;
        if (context.state !== "running") return finish("blocked");
        const node = context.createBufferSource();
        node.buffer = buffer;
        node.connect(context.destination);
        node.onended = () => {
          if (source === node) source = undefined;
          finish("played");
        };
        source = node;
        node.start();
        if (!waitForEnd) return finish("played");
        clearTimeout(timer);
        timer = setTimeout(timeout, 10000);
      } catch {
        finish("failed");
      }
    };
    const timeout = () => finish("failed");
    timer = setTimeout(timeout, 4500);
    try {
      audio.src = src;
      audio.onended = () => finish("played");
      audio.onerror = () => finish("failed");
      // Call play directly in touchend. A deferred play can lose iOS activation.
      void audio.play().then(() => {
        if (settled) return;
        if (!waitForEnd) return finish("played");
        clearTimeout(timer);
        timer = setTimeout(timeout, 10000);
      }, (error: DOMException) => {
        if (error.name === "NotAllowedError") void retryInContext();
        else finish("failed");
      });
    } catch {
      finish("failed");
    }
  });
}
