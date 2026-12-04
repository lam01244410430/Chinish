"use client";

export function zhVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang.replace("_", "-").toLowerCase() === "zh-cn") ?? voices.find((v) => v.lang.toLowerCase().startsWith("zh")) ?? null;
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
