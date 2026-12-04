"use client";

import { Volume2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { speak } from "@/lib/speech";

export function SpeakButton({ text, size = 20, className = "" }: { text: string; size?: number; className?: string }) {
  const t = useTranslations("word");
  const [noVoice, setNoVoice] = useState(false);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        aria-label={t("listen")}
        title={t("listen")}
        onClick={() => setNoVoice(!speak(text))}
        className={`inline-flex h-10 w-10 items-center justify-center rounded-full bg-brand-soft text-brand transition hover:bg-brand hover:text-white ${className}`}
      >
        <Volume2 size={size} />
      </button>
      {noVoice && <span role="status" className="text-xs text-muted">{t("noVoice")}</span>}
    </span>
  );
}
