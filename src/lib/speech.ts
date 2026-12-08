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

type NativeSpeech = {
  isAvailable(options: Record<string, never>): Promise<{ available: boolean }>;
  speak(options: { text: string; rate: number }, callback: (event?: { status: string; start?: number; end?: number }) => void): string | undefined;
  stop(options: { id: string }): Promise<void>;
};

function androidSpeech() {
  if (typeof window === "undefined") return;
  const { Capacitor } = window as Window & {
    Capacitor?: { getPlatform?: () => string; Plugins?: { ChinishSpeech?: NativeSpeech } };
  };
  if (Capacitor?.getPlatform?.() === "android") return Capacitor.Plugins?.ChinishSpeech;
}

let active: PlaybackHandle | null = null;

export function stopSpeech() {
  active?.stop();
}

function playback(onState: (state: PlaybackState) => void, cancel: () => void) {
  stopSpeech();
  const finish = () => {
    if (active !== handle) return false;
    active = null;
    onState({ status: "idle" });
    return true;
  };
  const handle: PlaybackHandle = {
    stop() {
      if (finish()) cancel();
    },
  };
  active = handle;
  return {
    handle,
    finish,
    playing(range: Extract<PlaybackState, { status: "playing" }>["range"]) {
      if (active === handle) onState({ status: "playing", range });
    },
  };
}

function rangeFor(text: string, start = -1, end = -1) {
  return Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start < end && end <= text.length
    ? { start, end }
    : null;
}

export function playSpeech(text: string, rate: number, onState: (state: PlaybackState) => void, onUnavailable?: () => void): PlaybackHandle | null {
  const native = androidSpeech();
  if (native) {
    let id: string | undefined;
    const owner = playback(onState, () => {
      if (id) void native.stop({ id }).catch(() => {});
    });
    id = native.speak({ text, rate }, (event) => {
      if (event?.status === "started") owner.playing(null);
      else if (event?.status === "range") owner.playing(rangeFor(text, event.start, event.end));
      else if (owner.finish() && event?.status !== "ended") onUnavailable?.();
    });
    if (id) return owner.handle;
    owner.finish();
    return null;
  }
  const voice = zhVoice();
  if (!voice) return null;
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = rate;
  const owner = playback(onState, () => window.speechSynthesis.cancel());
  u.onstart = () => owner.playing(null);
  u.onboundary = ({ charIndex, charLength }) => {
    owner.playing(Number.isInteger(charLength) ? rangeFor(text, charIndex, charIndex + charLength) : null);
  };
  u.onend = owner.finish;
  u.onerror = owner.finish;
  window.speechSynthesis.speak(u);
  return owner.handle;
}

/** Returns false if playback cannot be requested. Calls onStart only when audio begins. */
export function speak(text: string, rate = NORMAL_SPEECH_RATE, onStart?: () => void, onUnavailable?: () => void): boolean {
  let started = false;
  return Boolean(playSpeech(text, rate, (state) => {
    if (state.status === "playing" && !started) {
      started = true;
      onStart?.();
    }
  }, onUnavailable));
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
  const native = androidSpeech();
  if (native) return native.isAvailable({}).then(({ available }) => available, () => false);
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return resolve(false);
    if (window.speechSynthesis.getVoices().length) return resolve(Boolean(zhVoice()));
    const done = () => resolve(Boolean(zhVoice()));
    window.speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1200);
  });
}
