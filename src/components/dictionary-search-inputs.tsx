"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { normalizeDictionaryQuery } from "@/lib/dictionary";
import { recognizeHandwritingGroups, type HandwritingTemplates, type InkPoint } from "@/lib/handwriting-recognition";
import { ChinishIcon } from "./chinish-icons";
import styles from "./dictionary-search.module.css";

type BrowserRecognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
};

type RecognitionWindow = Window & {
  SpeechRecognition?: new () => BrowserRecognition;
  webkitSpeechRecognition?: new () => BrowserRecognition;
};

export function DictionarySearchInputs({ onInsert, onAppend, stopRef }: {
  onInsert: (text: string) => void;
  // Handwriting appends instead of replacing, so a second character can be
  // added after the first without losing it.
  onAppend: (text: string) => void;
  stopRef: { current: (() => void) | null };
}) {
  const t = useTranslations("dictionarySearch");
  const [mode, setMode] = useState<"mic" | "pen" | null>(null);
  const [status, setStatus] = useState("");
  const recognition = useRef<BrowserRecognition | null>(null);
  const handwritingId = useId();
  const pen = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function stop() {
      const active = recognition.current;
      recognition.current = null;
      active?.abort();
    }
    stopRef.current = () => {
      stop();
      setMode(null);
      setStatus("");
    };
    return () => {
      stopRef.current = null;
      stop();
    };
  }, [stopRef]);

  function startMic() {
    stopRef.current?.();
    if (mode === "mic") {
      setStatus(t("speechCancelled"));
      return;
    }
    const browser = window as RecognitionWindow;
    const SpeechRecognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!SpeechRecognition || !navigator.onLine) {
      setStatus(t(SpeechRecognition ? "speechNetwork" : "speechUnsupported"));
      return;
    }
    try {
      const active = new SpeechRecognition();
      active.lang = "zh-CN";
      active.interimResults = false;
      recognition.current = active;
      active.onresult = (event) => {
        if (recognition.current !== active) return;
        const final = Array.from(event.results).slice(event.resultIndex).find((result) => result.isFinal);
        const text = normalizeDictionaryQuery(final?.[0].transcript ?? "");
        if (text) {
          stopRef.current?.();
          onInsert(text);
        }
      };
      active.onerror = ({ error }) => {
        if (recognition.current !== active) return;
        recognition.current = null;
        setMode(null);
        if (error === "not-allowed" || error === "service-not-allowed") setStatus(t("speechDenied"));
        else if (error === "network") setStatus(t("speechNetwork"));
        else if (error === "aborted") setStatus(t("speechCancelled"));
        else setStatus(t("speechError"));
      };
      active.onend = () => {
        if (recognition.current !== active) return;
        recognition.current = null;
        setMode(null);
        setStatus(t("speechError"));
      };
      active.start();
      setMode("mic");
      setStatus(t("speechListening"));
    } catch (error) {
      stopRef.current?.();
      setStatus(t(error instanceof DOMException && error.name === "NotAllowedError" ? "speechDenied" : "speechError"));
    }
  }

  return (
    <>
      <button type="button" className={styles.control} aria-label={t("mic")} aria-pressed={mode === "mic"}
        title={t("speechProvider")} onClick={startMic}><ChinishIcon name="microphone" /></button>
      <button ref={pen} type="button" className={styles.control} aria-label={t("pen")} aria-expanded={mode === "pen"}
        aria-controls={mode === "pen" ? handwritingId : undefined} title={t("pen")} onClick={() => {
          stopRef.current?.();
          if (mode !== "pen") setMode("pen");
        }}><ChinishIcon name="pencil" /></button>
      {status && <p className={styles.status} role="status">{status}</p>}
      {mode === "pen" && <HandwritingPanel id={handwritingId} onClose={() => {
        setMode(null);
        pen.current?.focus();
      }} onSelect={(hanzi) => {
        onAppend(hanzi);
      }} />}
    </>
  );
}

function HandwritingPanel({ id, onClose, onSelect }: { id: string; onClose: () => void; onSelect: (hanzi: string) => void }) {
  const t = useTranslations("dictionarySearch");
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<InkPoint[][]>([]);
  const pointer = useRef<number | null>(null);
  const [templates, setTemplates] = useState<HandwritingTemplates>();
  const [failed, setFailed] = useState(false);
  const [completed, setCompleted] = useState<InkPoint[][]>([]);
  const groups = templates ? recognizeHandwritingGroups(completed, templates) : [];
  // Sequential reveal: only the first character's candidates are shown.
  // The next group's row appears after a candidate is chosen — choosing
  // clears that group's strokes, so the next group becomes the first one
  // left and its row shows. Later groups' strokes stay on the canvas
  // meanwhile.
  const visibleGroupIndex = groups.findIndex((group) => group.candidates.length > 0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/dictionary/handwriting-templates.json", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Missing handwriting templates");
        return response.json() as Promise<HandwritingTemplates>;
      })
      .then((data) => { if (!controller.signal.aborted) setTemplates(data); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);

  // The canvas fills the panel, so its backing store must follow its
  // displayed size (devicePixelRatio-aware). Stored strokes live in backing
  // coordinates, so rescale them to the new backing size on resize instead
  // of letting the browser stretch the bitmap.
  const canvasSize = useRef<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    function resize() {
      const rect = element!.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      const dpr = window.devicePixelRatio || 1;
      const next = { width: Math.max(1, Math.round(rect.width * dpr)), height: Math.max(1, Math.round(rect.height * dpr)) };
      const prev = canvasSize.current;
      if (prev && prev.width === next.width && prev.height === next.height) return;
      if (prev && strokes.current.length) {
        const scaleX = next.width / prev.width;
        const scaleY = next.height / prev.height;
        strokes.current = strokes.current.map((stroke) =>
          stroke.map(([x, y]) => [x * scaleX, y * scaleY] as InkPoint));
        setCompleted([...strokes.current]);
      }
      canvasSize.current = next;
      element!.width = next.width;
      element!.height = next.height;
      draw();
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
    // draw/strokes are refs; resize only needs to run on mount + resizes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw() {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    context.clearRect(0, 0, element.width, element.height);
    context.strokeStyle = context.fillStyle = getComputedStyle(element).color;
    // 5 CSS px wide at any size/DPR (backing width / displayed width = DPR).
    context.lineWidth = 5 * (element.width / element.getBoundingClientRect().width || 1);
    context.lineCap = context.lineJoin = "round";
    for (const stroke of strokes.current) {
      context.beginPath();
      if (stroke.length === 1) {
        context.arc(...stroke[0]!, context.lineWidth / 2, 0, 2 * Math.PI);
        context.fill();
      } else {
        context.moveTo(...stroke[0]!);
        stroke.slice(1).forEach((point) => context.lineTo(...point));
        context.stroke();
      }
    }
  }

  function point(event: PointerEvent<HTMLCanvasElement>): InkPoint {
    const element = event.currentTarget;
    const rect = element.getBoundingClientRect();
    return [(event.clientX - rect.left) * element.width / rect.width,
      (event.clientY - rect.top) * element.height / rect.height];
  }

  function updateInk(next: InkPoint[][]) {
    pointer.current = null;
    strokes.current = next;
    setCompleted([...next]);
    draw();
  }

  function selectCandidate(hanzi: string, groupIndex: number) {
    onSelect(hanzi);
    // Clear only the strokes that were just recognised, and keep the panel
    // open, so the next character can be drawn right away. The canvas keeps
    // focus so Escape still closes the panel from here.
    const taken = new Set(groups[groupIndex]?.strokes ?? []);
    updateInk(strokes.current.filter((stroke) => !taken.has(stroke)));
    canvas.current?.focus();
  }

  return (
    <section id={id} className={styles.handwriting} aria-label={t("pen")} onKeyDown={(event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    }}>
      <p>{t("drawHint")}</p>
      <canvas ref={canvas} aria-label={t("drawCanvas")} width={560} height={560} tabIndex={-1}
        onPointerDown={(event) => {
          if (pointer.current !== null || event.button !== 0 || strokes.current.length >= 48) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          pointer.current = event.pointerId;
          strokes.current.push([point(event)]);
          draw();
        }}
        onPointerMove={(event) => {
          if (pointer.current !== event.pointerId) return;
          const stroke = strokes.current.at(-1)!;
          if (stroke.length < 600) stroke.push(point(event));
          draw();
        }}
        onPointerUp={(event) => { if (pointer.current === event.pointerId) updateInk(strokes.current); }}
        onPointerCancel={(event) => { if (pointer.current === event.pointerId) updateInk(strokes.current.slice(0, -1)); }}
      />
      <div className={styles.inkRecognize}>
        <h3>{t("drawRecognize")}</h3>
        {failed ? (
          <p role="status">{t("drawError")}</p>
        ) : !templates ? (
          <p role="status">{t("drawLoading")}</p>
        ) : visibleGroupIndex >= 0 ? (
          <div key={visibleGroupIndex} className={styles.inkCandidates} role="group"
            aria-label={groups.length === 1 ? t("drawCandidates") : `${t("drawCandidates")} ${visibleGroupIndex + 1}`}>
            {groups[visibleGroupIndex]!.candidates.map((candidate, index) => <button type="button"
              className={`hanzi ${index === 0 ? styles.inkBest : styles.inkCandidate}`} key={candidate}
              aria-label={index === 0 ? `${candidate} (${t("drawBest")})` : candidate}
              onClick={() => selectCandidate(candidate, visibleGroupIndex)}>{candidate}</button>)}
          </div>
        ) : completed.length > 0 ? (
          <p role="status">{t("drawNoCandidates")}</p>
        ) : (
          <p role="status">{t("drawCandidatesEmpty")}</p>
        )}
      </div>
      <div className={styles.inkActions}>
        <button type="button" className="btn btn-ghost" disabled={!completed.length} onClick={() => updateInk(strokes.current.slice(0, -1))}><ChinishIcon name="arrow-back-up" size={18} />{t("drawUndo")}</button>
        <button type="button" className={`btn ${styles.inkDanger}`} disabled={!completed.length} onClick={() => updateInk([])}><ChinishIcon name="trash" size={18} />{t("drawClear")}</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}><ChinishIcon name="x" size={18} />{t("drawClose")}</button>
      </div>
    </section>
  );
}
