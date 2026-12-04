"use client";

export function zhVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const lang = (v: SpeechSynthesisVoice) => v.lang.replace("_", "-").toLowerCase();
  // Mandarin only: zh-HK, zh-yue and other topolect voices are skipped.
  const mandarin = (v: SpeechSynthesisVoice) => /^(zh|cmn)(-|$)/.test(lang(v)) && !/(^|-)(hk|mo|yue|wuu|nan|hak|gan|hsn)(-|$)/.test(lang(v));
  return voices.find((v) => lang(v) === "zh-cn") ?? voices.find(mandarin) ?? null;
}

/** Speaks Chinese text with the browser voice. Returns false when no Chinese voice exists. */
export function speak(text: string, rate = 0.85): boolean {
  const voice = zhVoice();
  if (!voice) return false;
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = rate;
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
