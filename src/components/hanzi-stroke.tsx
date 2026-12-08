"use client";

import { Pencil, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type HanziWriter from "hanzi-writer";

/** Stroke-order animation and tracing practice for one character (data: Make Me a Hanzi). */
export function HanziStroke({ char, size = 160, autoAnimate = false, showMetadata = false, controlsFullWidth = false }: { char: string; size?: number; autoAnimate?: boolean; showMetadata?: boolean; controlsFullWidth?: boolean }) {
  const t = useTranslations("word");
  const box = useRef<HTMLDivElement>(null);
  const writer = useRef<HanziWriter | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [mode, setMode] = useState<"idle" | "practice">("idle");
  const [mistakes, setMistakes] = useState<number | null>(null);
  const [metadata, setMetadata] = useState<{ strokes: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const el = box.current;
    setState("loading");
    setMode("idle");
    setMistakes(null);
    setMetadata(null);
    void import("hanzi-writer").then(({ default: HW }) => {
      if (cancelled || !el) return;
      el.querySelectorAll("svg.hw").forEach((n) => n.remove());
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "hw absolute inset-0");
      svg.setAttribute("width", String(size));
      svg.setAttribute("height", String(size));
      el.appendChild(svg);
      const styles = getComputedStyle(document.documentElement);
      const themeColor = (name: string) => styles.getPropertyValue(name).trim();
      writer.current = HW.create(svg as unknown as HTMLElement, char, {
        width: size,
        height: size,
        padding: 8,
        strokeColor: themeColor("--color-ink"),
        outlineColor: themeColor("--color-stroke-outline"),
        highlightColor: themeColor("--color-jade"),
        drawingColor: themeColor("--color-brand"),
        radicalColor: themeColor("--color-brand"),
        strokeAnimationSpeed: 1.2,
        delayBetweenStrokes: 180,
        charDataLoader: (c, onLoad, onError) => {
          fetch(`/api/strokes/${encodeURIComponent(c)}`)
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
            .then((data) => {
              if (!cancelled) setMetadata({ strokes: data.strokes.length });
              onLoad(data);
            }, onError);
        },
        onLoadCharDataSuccess: () => {
          if (cancelled) return;
          setState("ready");
          if (autoAnimate) void writer.current?.animateCharacter();
        },
        onLoadCharDataError: () => !cancelled && setState("missing"),
      });
    });
    return () => {
      cancelled = true;
      el?.querySelectorAll("svg.hw").forEach((n) => n.remove());
    };
  }, [char, size, autoAnimate]);

  const animate = () => {
    setMode("idle");
    setMistakes(null);
    writer.current?.cancelQuiz();
    void writer.current?.showCharacter().then(() => writer.current?.animateCharacter());
  };
  const practice = () => {
    setMode("practice");
    setMistakes(null);
    void writer.current?.quiz({
      showHintAfterMisses: 2,
      onComplete: (s) => {
        setMistakes(s.totalMistakes);
        setMode("idle");
      },
    });
  };

  return (
    <div className={`${controlsFullWidth ? "flex w-full" : "inline-flex"} flex-col items-center gap-2`}>
      {showMetadata && metadata && <div className="text-center text-sm text-muted">
        <p>{t("strokeCount", { n: metadata.strokes })}</p>
      </div>}
      <div
        ref={box}
        className="relative touch-none rounded-xl border border-line bg-white"
        style={{ width: size, height: size }}
        aria-label={char}
        role="img"
      >
        <svg className="absolute inset-0 text-line" width={size} height={size} aria-hidden>
          <g stroke="currentColor" strokeDasharray="4 4">
            <line x1="0" y1="0" x2={size} y2={size} />
            <line x1={size} y1="0" x2="0" y2={size} />
            <line x1={size / 2} y1="0" x2={size / 2} y2={size} />
            <line x1="0" y1={size / 2} x2={size} y2={size / 2} />
          </g>
        </svg>
        {state === "missing" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-white/90 p-2 text-center">
            <span className="hanzi text-5xl">{char}</span>
            <span className="text-xs text-muted">{t("noStroke")}</span>
          </div>
        )}
      </div>
      {state === "ready" && (
        <div className={`flex gap-2 ${controlsFullWidth ? "w-full" : ""}`}>
          <button type="button" onClick={animate} className={`btn btn-ghost min-h-11 text-xs ${controlsFullWidth ? "min-w-0 flex-1 justify-center whitespace-nowrap px-2" : "px-2.5"}`}><Play size={14} />{t("animate")}</button>
          <button type="button" onClick={practice} className={`btn min-h-11 text-xs ${controlsFullWidth ? "min-w-0 flex-1 justify-center whitespace-nowrap px-2" : "px-2.5"} ${mode === "practice" ? "btn-jade" : "btn-ghost"}`}><Pencil size={14} />{t("practice")}</button>
        </div>
      )}
      <p className="min-h-4 text-xs text-muted" role="status">
        {mode === "practice" ? t("practiceHint") : mistakes != null ? t("practiceDone", { n: mistakes }) : ""}
      </p>
    </div>
  );
}
