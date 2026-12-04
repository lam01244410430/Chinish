"use client";

let ctx: AudioContext | null = null;

function tone(freq: number, start: number, duration: number, type: OscillatorType = "sine", gain = 0.08) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, ctx.currentTime + start);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
  osc.connect(g).connect(ctx.destination);
  osc.start(ctx.currentTime + start);
  osc.stop(ctx.currentTime + start + duration);
}

/** Short synthesised feedback sounds; no audio files needed. */
export function sfx(kind: "correct" | "wrong" | "win" | "tap") {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    if (kind === "correct") { tone(660, 0, 0.12); tone(990, 0.1, 0.18); }
    else if (kind === "wrong") { tone(220, 0, 0.25, "triangle", 0.1); }
    else if (kind === "tap") { tone(520, 0, 0.05, "sine", 0.04); }
    else [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.25));
  } catch {
    // Audio is optional.
  }
}
