let sharedFxCtx: AudioContext | null = null;

function getFxCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!sharedFxCtx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    sharedFxCtx = new AudioCtx();
  }
  if (sharedFxCtx.state === "suspended") {
    void sharedFxCtx.resume();
  }
  return sharedFxCtx;
}

export function playSoundEffect(kind: "correct" | "wrong" | "complete" | "tap", enabled = true): void {
  if (!enabled) return;
  const ctx = getFxCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const playTone = (freq: number, start: number, duration: number, type: OscillatorType, gainVal: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(gainVal, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  };

  if (kind === "tap") {
    playTone(520, now, 0.055, "sine", 0.06);
  } else if (kind === "correct") {
    playTone(523.25, now, 0.12, "triangle", 0.12);
    playTone(659.25, now + 0.08, 0.18, "triangle", 0.12);
  } else if (kind === "wrong") {
    playTone(220, now, 0.14, "sawtooth", 0.06);
    playTone(175, now + 0.09, 0.22, "sawtooth", 0.055);
  } else if (kind === "complete") {
    playTone(523.25, now, 0.14, "triangle", 0.12);
    playTone(659.25, now + 0.1, 0.14, "triangle", 0.12);
    playTone(783.99, now + 0.2, 0.18, "triangle", 0.12);
    playTone(1046.5, now + 0.32, 0.38, "triangle", 0.14);
  }
}

export function speakText(text: string, lang = "es-ES", rate = 0.95): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang;
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    const match = voices.find((v) => v.lang.toLowerCase().startsWith(lang.split("-")[0].toLowerCase()));
    if (match) {
      utter.voice = match;
    }
    window.speechSynthesis.speak(utter);
  } catch {
    // Gracefully skip if browser speech synthesis is unavailable
  }
}

// Convert Float32 microphone samples (16kHz) to raw 16-bit little-endian PCM base64
export function float32ToPcm16Base64(float32: Float32Array): string {
  const len = float32.length;
  const buffer = new ArrayBuffer(len * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < len; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

// Convert raw 16-bit little-endian PCM base64 (24kHz) into Float32 samples
export function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(len / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}
