"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { MotionConfig, motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function LessonFeedback({ correct, busy, onContinue, children, motionOff }: {
  correct: boolean; busy: boolean; onContinue: () => void; children: ReactNode; motionOff: boolean;
}) {
  const t = useTranslations("lesson");
  const card = useRef<HTMLDivElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const [topSpace, setTopSpace] = useState(128);
  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const measure = () => setTopSpace(Math.max(32, (document.querySelector('[data-testid="lesson-quiz"] [role="progressbar"]')?.getBoundingClientRect().bottom ?? 96) + 16));
    measure();
    window.addEventListener("resize", measure);
    nextButton.current?.focus({ preventScroll: true });
    return () => { window.removeEventListener("resize", measure); document.body.style.overflow = overflow; previous?.focus({ preventScroll: true }); };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ds-scrim px-4 pb-6" style={{ paddingTop: topSpace }} onClick={(e) => {
      if (e.target === e.currentTarget && !busy) onContinue();
    }}>
      <Card ref={card} role="dialog" aria-modal="true" aria-label={correct ? t("correct") : t("wrong")}
        data-testid="feedback" data-correct={correct}
        style={{ maxHeight: `calc(100dvh - ${topSpace + 24}px)` }}
        className="flex w-full max-w-md flex-col gap-4 overflow-hidden p-4 shadow-ds-float sm:p-5"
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
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          <MotionConfig reducedMotion={motionOff ? "always" : "user"}>
            <motion.div initial={{ scale: 1, x: 0 }} animate={correct ? { scale: [1, 0.98, 1] } : { x: [0, -5, 5, -3, 3, 0] }} transition={{ duration: 0.22 }}>
              {children}
            </motion.div>
          </MotionConfig>
        </div>
        <Button ref={nextButton} size="lg" disabled={busy} onClick={onContinue}
          className="w-full" data-testid="continue">{t("continue")}</Button>
      </Card>
    </div>
  );
}
