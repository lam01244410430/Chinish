"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { normalizeDictionaryQuery } from "@/lib/dictionary";
import { recognizeHandwriting, type HandwritingTemplates, type InkPoint } from "@/lib/handwriting-recognition";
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

export function DictionarySearchInputs({ onInsert, stopRef }: {
  onInsert: (text: string) => void;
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
        setMode(null);
        onInsert(hanzi);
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
  const candidates = templates ? recognizeHandwriting(completed, templates) : [];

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

  function draw() {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    context.clearRect(0, 0, element.width, element.height);
    context.strokeStyle = context.fillStyle = getComputedStyle(element).color;
    context.lineWidth = 9;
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

  return (
    <section id={id} className={styles.handwriting} aria-label={t("pen")} onKeyDown={(event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    }}>
      <p>{t("drawHint")}</p>
      <canvas ref={canvas} aria-label={t("drawCanvas")} width={560} height={560}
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
      <div className={styles.inkActions}>
        <button type="button" disabled={!completed.length} onClick={() => updateInk(strokes.current.slice(0, -1))}>{t("drawUndo")}</button>
        <button type="button" disabled={!completed.length} onClick={() => updateInk([])}>{t("drawClear")}</button>
        <button type="button" onClick={onClose}>{t("drawClose")}</button>
      </div>
      {candidates.length > 0 && <div className={styles.inkActions} role="group" aria-label={t("drawCandidates")}>
        {candidates.map((candidate) => <button type="button" className="hanzi" key={candidate}
          onClick={() => onSelect(candidate)}>{candidate}</button>)}
      </div>}
      <p role="status">
        {failed ? t("drawError") : !templates ? t("drawLoading") : completed.length > 0 && candidates.length === 0 ? t("drawNoCandidates") : ""}
      </p>
    </section>
  );
}
