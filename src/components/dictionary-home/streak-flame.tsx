"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { DictionaryStreak } from "@/lib/dictionary-history";
import styles from "./streak-flame.module.css";

// Team-built layered SVG flame (plan §7): a swappable asset slot lives
// under public/brand/streak/ for a Lam-supplied source; until one arrives
// this layered SVG is the default. The flame bottom curve sits at y=52 in
// the 64-unit viewBox, and the streak number is placed as SVG text whose
// baseline is measured from the VISIBLE glyph (canvas
// actualBoundingBoxAscent/Descent after document.fonts.ready), so the ink
// centre straddles the bottom curve — half the number inside the flame,
// half outside — within ±2px at 1440px and 390px.
const FLAME_BOTTOM = 52;
// Fallback baseline when the canvas measurement is unavailable: ink ascent
// ~14 and descent ~0 for the 20-unit digits, so the baseline sits 7 units
// below the flame bottom curve.
const FALLBACK_BASELINE = 59;

const TIER_COLORS: Record<number, string> = {
  3: "#f59e0b",
  7: "#ea580c",
  10: "#dc2626",
  30: "#db2777",
  50: "#7c3aed",
  100: "#2563eb",
  200: "#0f766e",
  300: "#ca8a04",
};
const BASE_FLAME = "#f97316";
const UNLIT_FLAME = "#d0d5dd";
const UNLIT_TONGUE = "#e4e7ec";

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

export function StreakFlame({ streak }: { streak: DictionaryStreak }) {
  const t = useTranslations("dictionaryHome");
  const { tier, litToday, count, milestoneJustReached } = streak;
  const color = litToday ? (TIER_COLORS[tier] ?? BASE_FLAME) : UNLIT_FLAME;
  const tongue = litToday ? "#ffffff" : UNLIT_TONGUE;
  const reduced = useReducedMotion();
  const [baselineY, setBaselineY] = useState(FALLBACK_BASELINE);
  const [displayCount, setDisplayCount] = useState(count);
  const [burst, setBurst] = useState(false);
  const initialCountRef = useRef<number | null>(null);
  const textRef = useRef<SVGTextElement | null>(null);

  // Count-up (0.5s) on a real increase; the final value is set immediately
  // on hydration and under reduced motion.
  useEffect(() => {
    if (reduced || count === displayCount) {
      setDisplayCount(count);
      return;
    }
    const from = displayCount;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 500);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplayCount(Math.round(from + (count - from) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // displayCount is intentionally read once per count change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, reduced]);

  // Milestone burst (0.8s): only when the live count grows past the mount
  // count to a milestone — never replayed on reload.
  useEffect(() => {
    if (initialCountRef.current === null) {
      initialCountRef.current = count;
      return;
    }
    if (litToday && milestoneJustReached && count > initialCountRef.current && !reduced) {
      setBurst(true);
      const timer = window.setTimeout(() => setBurst(false), 900);
      return () => window.clearTimeout(timer);
    }
  }, [count, litToday, milestoneJustReached, reduced]);

  // Measure the visible glyph once the font is ready. SVG text y IS the
  // baseline, so: inkCentre = y + (descent - ascent) / 2; want inkCentre =
  // FLAME_BOTTOM, hence y = FLAME_BOTTOM + (ascent - descent) / 2. Digits
  // share ascent/descent, so one measurement per mount is enough.
  useEffect(() => {
    let cancelled = false;
    const measure = () => {
      try {
        const canvas = document.createElement("canvas").getContext("2d");
        if (!canvas) return;
        // Canvas font does NOT accept CSS var(): the literal var() string
        // silently fell back to 10px sans-serif, so the baseline was
        // computed from 10px metrics while the glyph renders at 20px and
        // the number sat ~4px too high. Resolve the real family from the
        // rendered text element instead.
        const el = textRef.current;
        const family = el ? getComputedStyle(el).fontFamily : "sans-serif";
        canvas.font = `700 20px ${family}`;
        const m = canvas.measureText(String(displayCount));
        const ascent = m.actualBoundingBoxAscent ?? 14;
        const descent = m.actualBoundingBoxDescent ?? 0;
        if (!cancelled) setBaselineY(FLAME_BOTTOM + (ascent - descent) / 2);
      } catch {
        // Keep the fallback baseline.
      }
    };
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) measure();
      }).catch(measure);
    } else {
      measure();
    }
    return () => {
      cancelled = true;
    };
    // Digit glyph metrics do not change with the count value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const animated = litToday && !reduced;
  return (
    <div className={styles.flameWrap} data-testid="streak-flame" data-tier={tier} data-lit={litToday ? "true" : "false"}>
      <svg className={styles.flameSvg} viewBox="0 0 64 64" role="img" aria-label={litToday ? t("streakFlameLit") : t("streakFlameUnlit")}>
        <g className={`${styles.flameBody} ${animated ? styles.flameBodyAnimated : ""} ${burst ? styles.burst : ""}`}>
          <path
            d="M32 4 C36 14 50 20 50 36 C50 46 42 52 32 52 C22 52 14 46 14 36 C14 28 20 24 23 17 C25 21 27 22 29 22 C28 15 29 9 32 4 Z"
            fill={color}
          />
          <path
            className={animated ? styles.tongueAnimated : ""}
            d="M32 22 C35 28 41 30 41 38 C41 44 37 47 32 47 C27 47 23 44 23 38 C23 33 27 30 28 26 C29 29 30 29 32 29 C31 26 31 24 32 22 Z"
            fill={tongue}
            opacity={litToday ? 0.9 : 1}
          />
          {animated ? (
            <g fill="#fde68a">
              <circle className={styles.ember} cx={24} cy={44} r={1.5} />
              <circle className={`${styles.ember} ${styles.emberDelay1}`} cx={40} cy={42} r={1.5} />
              <circle className={`${styles.ember} ${styles.emberDelay2}`} cx={32} cy={38} r={1.2} />
            </g>
          ) : null}
        </g>
        {count > 0 ? (
          <text ref={textRef} x={32} y={baselineY} textAnchor="middle" className={`${styles.number} ${litToday ? "" : styles.numberUnlit}`}>
            {displayCount}
          </text>
        ) : null}
      </svg>
      <p className={styles.dayUnit} aria-hidden>{t("dayUnit")}</p>
    </div>
  );
}
