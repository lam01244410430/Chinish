"use client";

export function zhVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const lang = (v: SpeechSynthesisVoice) => v.lang.replace("_", "-").toLowerCase();
  const mandarin = (v: SpeechSynthesisVoice) => {
    const [primary, ...rest] = lang(v).split("-");
    if (primary === "cmn") return true;
    if (primary !== "zh") return false;
    // A 3-letter subtag after "zh" names a language (yue, wuu, cdo, ...): only cmn is Mandarin.
    const extlang = rest.find((t) => /^[a-z]{3}$/.test(t));
    if (extlang) return extlang === "cmn";
    // Plain zh-HK / zh-MO voices are Cantonese.
    return !rest.some((t) => t === "hk" || t === "mo");
  };
  return voices.find((v) => lang(v) === "zh-cn") ?? voices.find(mandarin) ?? null;
}

/** Slow practice rate (0.5x, as Duolingo's turtle button) and normal rate (1x). */
export const SLOW_SPEECH_RATE = 0.5;
export const NORMAL_SPEECH_RATE = 1;

export type PlaybackState =
  | { status: "idle" }
  | { status: "playing"; range: { start: number; end: number } | null };
export type PlaybackHandle = { stop(): void };

let active: { onState: (state: PlaybackState) => void } | null = null;

export function playSpeech(text: string, rate: number, onState: (state: PlaybackState) => void): PlaybackHandle | null {
  const voice = zhVoice();
  if (!voice) return null;
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = rate;
  if (active) {
    const previous = active;
    active = null;
    previous.onState({ status: "idle" });
    window.speechSynthesis.cancel();
  }
  const owner = { onState };
  const handle: PlaybackHandle = {
    stop() {
      if (active !== owner) return;
      active = null;
      onState({ status: "idle" });
      window.speechSynthesis.cancel();
    },
  };
  active = owner;
  u.onstart = () => {
    if (active === owner) onState({ status: "playing", range: null });
  };
  u.onboundary = (event) => {
    if (active !== owner) return;
    const { charIndex, charLength } = event;
    const valid = Number.isInteger(charIndex) && charIndex >= 0 && charIndex < text.length
      && Number.isInteger(charLength) && charLength > 0 && charIndex + charLength <= text.length;
    onState({ status: "playing", range: valid ? { start: charIndex, end: charIndex + charLength } : null });
  };
  const finish = () => {
    if (active !== owner) return;
    active = null;
    onState({ status: "idle" });
  };
  u.onend = finish;
  u.onerror = finish;
  window.speechSynthesis.speak(u);
  return handle;
}

/** Speaks Chinese text with the browser voice. Returns false when no Chinese voice exists. */
export function speak(text: string, rate = NORMAL_SPEECH_RATE, onStart?: () => void): boolean {
  let started = false;
  return Boolean(playSpeech(text, rate, (state) => {
    if (state.status === "playing" && !started) {
      started = true;
      onStart?.();
    }
  }));
}

export function glyphHighlight(text: string, state: PlaybackState): { text: string; active: boolean }[] {
  let offset = 0;
  return Array.from(text, (glyph) => {
    const start = offset;
    offset += glyph.length;
    const active = state.status === "playing"
      && (state.range === null || (start < state.range.end && offset > state.range.start));
    return { text: glyph, active };
  });
}

/** Voices load asynchronously in some browsers; resolves once the list is known. */
export function voicesReady(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return resolve(false);
    if (window.speechSynthesis.getVoices().length) return resolve(Boolean(zhVoice()));
    const done = () => resolve(Boolean(zhVoice()));
    window.speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1200);
  });
}
