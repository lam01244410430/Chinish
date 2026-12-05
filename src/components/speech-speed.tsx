"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

const STORAGE_KEY = "chinish-speech-rate";
export function useSpeechRate() {
  const [rate, setRate] = useState(0.85);
  useEffect(() => {
    const read = () => {
      try {
        const stored = Number(localStorage.getItem(STORAGE_KEY));
        if ([0.5, 0.85, 1].includes(stored)) setRate(stored);
      } catch { /* Storage may be unavailable in private browsing. */ }
    };
    read();
    window.addEventListener("storage", read);
    window.addEventListener("speech-rate", read);
    return () => {
      window.removeEventListener("storage", read);
      window.removeEventListener("speech-rate", read);
    };
  }, []);
  function selectRate(value: number) {
    setRate(value);
    try { localStorage.setItem(STORAGE_KEY, String(value)); } catch { /* Keep the in-memory selection. */ }
    window.dispatchEvent(new Event("speech-rate"));
  }
  return [rate, selectRate] as const;
}

export function SpeechSpeed({ rate, onChange }: { rate: number; onChange: (rate: number) => void }) {
  const t = useTranslations("audio");
  return (
    <select aria-label={t("speed")} value={rate} onChange={(e) => onChange(Number(e.target.value))} className="input !w-auto text-sm">
      <option value={0.5}>{t("slow")}</option>
      <option value={0.85}>0.85x</option>
      <option value={1}>1x</option>
    </select>
  );
}
