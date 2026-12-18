// Touch browsers require a user gesture before starting an audio context.
let context: AudioContext | undefined;
export function enableAudio() {
  try {
    if (!globalThis.AudioContext) return;
    context ??= new AudioContext();
    if (context.state !== "running") void context.resume().catch(() => {});
  } catch {
    // The visual reward and speech still work without Web Audio.
  }
}

export function activeAudioContext() {
  return context?.state === "running" ? context : undefined;
}

export function playSuccessSound() {
  if (!context || context.state !== "running") return;
  const audio = context;
  const start = audio.currentTime;
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  tone.frequency.value = 1046.5;
  volume.gain.setValueAtTime(0, start);
  volume.gain.linearRampToValueAtTime(0.12, start + 0.008);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.19);
  tone.connect(volume).connect(audio.destination);
  tone.start(start);
  tone.stop(start + 0.2);
}
