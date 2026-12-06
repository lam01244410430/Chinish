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

/** Speaks Chinese text with the browser voice. Returns false when no Chinese voice exists. `onStart` runs once sound begins. */
export function speak(text: string, rate = NORMAL_SPEECH_RATE, onStart?: () => void): boolean {
  const voice = zhVoice();
  if (!voice) return false;
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = rate;
  if (onStart) u.onstart = onStart;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
  return true;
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
