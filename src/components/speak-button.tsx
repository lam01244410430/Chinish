"use client";

import { Volume2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { NORMAL_SPEECH_RATE, SLOW_SPEECH_RATE, speak } from "@/lib/speech";

/**
 * One Listen button that opens two immediate actions: normal speed (1x) and
 * slow speed (0.5x, the same slow rate Duolingo's turtle button uses).
 * Each action plays immediately, closes the group and returns focus to the
 * trigger. Escape closes the group without reaching an outer dialog.
 */
export function SpeakButton({ text, size = 20, className = "", label, large = false, onPlaybackResult }: {
  text: string; size?: number; className?: string; label?: string; large?: boolean;
  onPlaybackResult?: (ok: boolean) => void;
}) {
  const t = useTranslations("word");
  const ta = useTranslations("audio");
  const [open, setOpen] = useState(false);
  const [noVoice, setNoVoice] = useState(false);
  const groupId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstActionRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (open) firstActionRef.current?.focus();
  }, [open ]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open ]);

  function play(rate: number) {
    const ok = speak(text, rate);
    setNoVoice(!ok);
    onPlaybackResult?.(ok);
    setOpen(false);
    triggerRef.current?.focus();
  }

  const triggerClass = large
    ? "flex h-20 w-20 items-center justify-center rounded-2xl bg-brand text-white shadow-[0_4px_0_var(--color-brand-dark)] transition active:translate-y-1 active:shadow-none"
    : "inline-flex h-11 w-11 items-center justify-center rounded-full bg-brand-soft text-brand transition hover:bg-brand hover:text-white";

  return (
    <span ref={rootRef} className="relative inline-flex items-center gap-2">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label ?? t("listen")}
        title={label ?? t("listen")}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={groupId}
        onClick={() => setOpen((v) => !v)}
        className={`${triggerClass} ${className}`}
      >
        <Volume2 size={size} />
      </button>
      {open && (
        <span
          id={groupId}
          role="group"
          aria-label={t("listen")}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              triggerRef.current?.focus();
            }
          }}
          onBlur={(e) => {
            // Tabbing past the last action leaves the group: close it.
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
          }}
          className="absolute left-0 top-full z-50 mt-2 flex flex-col gap-1 rounded-xl border border-line bg-white p-1.5 shadow-lg"
        >
          <button ref={firstActionRef} type="button" onClick={() => play(NORMAL_SPEECH_RATE)}
            className="flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold whitespace-nowrap hover:bg-paper">
            <Volume2 size={16} />{ta("listenNormal")}
          </button>
          <button type="button" onClick={() => play(SLOW_SPEECH_RATE)}
            className="flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold whitespace-nowrap hover:bg-paper">
            <Volume2 size={16} />{ta("listenSlow")}
          </button>
        </span>
      )}
      {noVoice && !onPlaybackResult && <span role="status" className="text-xs text-muted">{t("noVoice")}</span>}
    </span>
  );
}
