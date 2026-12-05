"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";

export function LessonFeedback({ correct, busy, onContinue, children }: {
  correct: boolean; busy: boolean; onContinue: () => void; children: ReactNode;
}) {
  const t = useTranslations("lesson");
  const card = useRef<HTMLDivElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    nextButton.current?.focus();
    return () => { document.body.style.overflow = overflow; previous?.focus(); };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 px-4 py-16" onClick={(e) => {
      if (e.target === e.currentTarget && !busy) onContinue();
    }}>
      <div ref={card} role="dialog" aria-modal="true" aria-label={correct ? t("correct") : t("wrong")}
        data-testid="feedback" data-correct={correct}
        className={`flex max-h-[calc(100dvh-8rem)] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-2xl border p-5 shadow-xl ${correct ? "border-jade bg-jade-soft" : "border-brand bg-brand-soft"}`}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !busy) { e.preventDefault(); onContinue(); }
          if (e.key === "Enter" && e.target === card.current && !busy) { e.preventDefault(); onContinue(); }
          if (e.key !== "Tab") return;
          const buttons = card.current?.querySelectorAll<HTMLElement>('button:not(:disabled), select, a[href], [tabindex="0"]');
          if (!buttons?.length) return;
          const first = buttons[0]!;
          const last = buttons[buttons.length - 1]!;
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }}>
        {children}
        <button ref={nextButton} type="button" autoFocus disabled={busy} onClick={onContinue}
          className={`btn w-full py-3 text-base ${correct ? "btn-jade" : "btn-primary"}`} data-testid="continue">{t("continue")}</button>
      </div>
    </div>
  );
}
