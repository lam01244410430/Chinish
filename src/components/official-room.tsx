"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { ExamQuestion } from "@/server/exam-gen";
import type { ExamView } from "@/server/exams";
import { useDialogFocusTrap } from "./use-dialog-focus-trap";

const SECTION_ZH = { listening: "听力", reading: "阅读", writing: "书写" } as const;
const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
const pageNames = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}-${String(i + 1).padStart(2, "0")}.png`);
const shown = (q: ExamQuestion, v: string) => (q.sheet !== "tf" ? v : v === "T" ? "✓" : "✗");

/** Exam room for an official paper: the published pages and recording on the left, our answer sheet on the right. */
export function OfficialRoom({ attemptId, candidate }: { attemptId: string; candidate: string }) {
  const t = useTranslations("exam");
  const [exam, setExam] = useState<ExamView | null>(null);
  const [error, setError] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [left, setLeft] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const deadline = useRef(0);
  const confirmDialog = useRef<HTMLDivElement>(null);
  const confirmCancelButton = useRef<HTMLButtonElement>(null);
  const confirmTitleId = useId();
  const confirmDescriptionId = useId();
  const draft = useRef(false);
  const live = useRef<{ answers: Record<string, string>; items: ExamQuestion[] }>({ answers: {}, items: [] });

  const apply = useCallback((e: ExamView) => {
    setExam(e);
    setAnswers((prev) => ({ ...e.answers, ...prev }));
    if (e.status === "running") {
      deadline.current = Date.now() + e.secondsLeft * 1000;
      setLeft(e.secondsLeft);
    }
    setConfirm(false);
  }, []);

  // Saves go out one at a time, each with the answers as they are when it is sent, so an older save never lands last.
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const flush = useCallback(() => {
    const send = async () => {
      const { answers: a, items } = live.current;
      const mine = Object.fromEntries(items.filter((q) => a[q.number] !== undefined).map((q) => [q.number, a[q.number]!]));
      if (Object.keys(mine).length) await api(`/api/exams/${attemptId}/answer`, { body: { answers: mine } });
    };
    return (sending.current = sending.current.catch(() => undefined).then(send));
  }, [attemptId]);

  const refresh = useCallback(
    () => api<ExamView>(`/api/exams/${attemptId}`).then((e) => apply(e), () => setError(true)),
    [attemptId, apply],
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);

  useDialogFocusTrap({
    open: confirm,
    dialogRef: confirmDialog,
    initialFocusRef: confirmCancelButton,
    onClose: () => setConfirm(false),
  });

  const running = exam?.status === "running" ? exam : null;
  const sectionIndex = running?.sectionIndex ?? -1;

  // The server owns the clock: when the local countdown ends, ask it where the attempt stands.
  useEffect(() => {
    if (sectionIndex < 0) return;
    const id = setInterval(() => {
      const s = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        clearInterval(id);
        void flush().catch(() => undefined).then(refresh);
      }
    }, 500);
    return () => clearInterval(id);
  }, [sectionIndex, refresh, flush]);

  const section = running ? running.paper.sections[running.sectionIndex]! : null;
  live.current = { answers, items: section?.items ?? [] };

  // Text being typed is saved after a pause, so a reload keeps the draft.
  useEffect(() => {
    if (!draft.current) return;
    const id = setTimeout(() => {
      draft.current = false;
      void flush().catch(() => undefined);
    }, 1500);
    return () => clearTimeout(id);
  }, [answers, flush]);

  const save = (number: number, value: string) => {
    api(`/api/exams/${attemptId}/answer`, { body: { answers: { [number]: value } } }).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };
  const choose = (number: number, value: string) => {
    setAnswers((a) => ({ ...a, [number]: value }));
    save(number, value);
  };

  const closeSection = async () => {
    if (!running) return;
    setConfirm(false);
    const last = running.sectionIndex === running.paper.sections.length - 1;
    try {
      await flush();
      apply(await api<ExamView>(last ? `/api/exams/${attemptId}/submit` : `/api/exams/${attemptId}/section`, last ? { method: "POST" } : { body: { from: running.sectionIndex } }));
    } catch {
      setSaveFailed(true);
    }
  };

  if (error) return <p className="card p-6 text-center" role="alert">{t("loadFailed")}</p>;
  if (!exam) return <p className="p-10 text-center text-muted">{t("loading")}</p>;
  const info = exam.paper.official!;
  const file = (name: string) => `/api/official/${info.id}/${name}`;

  if (exam.status === "submitted") {
    const correct = exam.result.reduce((n, r) => n + r.correct, 0);
    const total = exam.result.reduce((n, r) => n + r.total, 0);
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-5" data-testid="exam-result">
        <div>
          <h1 className="hanzi text-2xl font-extrabold">{info.title}</h1>
          <p className="mt-1 text-sm text-muted">{t("officialNote")}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          {exam.result.map((r) => (
            <div key={r.kind} className="card p-4 text-center">
              <div className="text-sm text-muted"><span className="hanzi">{SECTION_ZH[r.kind]}</span> · {t(r.kind)}</div>
              <div className="text-2xl font-extrabold">{r.total ? `${r.correct}/${r.total}` : "–"}</div>
              {r.ungraded > 0 && <div className="text-xs text-muted">{t("selfCheck", { n: r.ungraded })}</div>}
            </div>
          ))}
          <div className="card border-brand p-4 text-center">
            <div className="text-sm text-muted">{t("total")}</div>
            <div className="text-2xl font-extrabold text-brand" data-testid="exam-total">{correct}/{total}</div>
            <div className="text-xs text-muted">{total ? Math.round((correct / total) * 100) : 0}%</div>
          </div>
        </div>
        <h2 className="text-lg font-bold">{t("review")}</h2>
        <ol className="grid gap-1.5 sm:grid-cols-2">
          {exam.paper.sections.flatMap((s) => s.items).map((q) => {
            const key = exam.keys[q.number];
            const mine = (exam.answers[q.number] ?? "").trim();
            const ref = exam.refs[q.number];
            return (
              <li key={q.number} className={`card flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2 text-sm ${key === undefined ? "sm:col-span-2" : ""}`}>
                <span className="w-8 font-bold">{q.number}</span>
                {key === undefined ? (
                  <>
                    <span className="hanzi flex-1 whitespace-pre-wrap">{mine || t("blank")}</span>
                    {ref && <span className="hanzi basis-full text-jade">{t("refAnswer")} {ref}</span>}
                  </>
                ) : (
                  <>
                    <span className={`hanzi font-semibold ${mine === key ? "text-jade" : "text-brand"}`}>{mine ? shown(q, mine) : t("blank")}</span>
                    {mine !== key && <span className="hanzi text-jade">{t("correctIs")} {shown(q, key)}</span>}
                  </>
                )}
              </li>
            );
          })}
        </ol>
        <h2 className="text-lg font-bold">{t("transcriptKey")}</h2>
        <div className="flex flex-col gap-2">
          {pageNames("after", info.afterPages).map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p} src={file(p)} alt="" loading="lazy" className="w-full rounded border border-line bg-white" />
          ))}
        </div>
        <Link href="/exam" className="btn btn-primary self-start">{t("back")}</Link>
      </div>
    );
  }

  const sec = section!;
  const lastSection = exam.sectionIndex === exam.paper.sections.length - 1;
  const answered = sec.items.filter((i) => (answers[i.number] ?? "").trim()).length;
  const bubble = (q: ExamQuestion, id: string, label: string) => {
    const on = answers[q.number] === id;
    return (
      <button key={id} type="button" role="radio" aria-checked={on} data-testid={`sheet-${q.number}-${id}`} onClick={() => choose(q.number, id)}
        className={`hanzi h-8 min-w-8 rounded-full border px-1 text-sm font-bold ${on ? "border-[#1f3a5f] bg-[#1f3a5f] text-white" : "border-muted bg-white"}`}>{label}</button>
    );
  };
  const typed = (q: ExamQuestion, clean: (v: string) => string = (v) => v) => ({
    value: answers[q.number] ?? "",
    lang: "zh",
    autoComplete: "off",
    "aria-label": t("answerForQuestion", { number: q.number }),
    "data-testid": `sheet-${q.number}`,
    onChange: (e: { target: { value: string } }) => {
      draft.current = true;
      setAnswers((a) => ({ ...a, [q.number]: clean(e.target.value) }));
    },
    onBlur: (e: { target: { value: string } }) => save(q.number, clean(e.target.value)),
  });

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-page text-ink" data-testid="exam-room">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-line bg-white px-4 py-2 text-ink">
        <div className="hanzi font-bold">{info.title}</div>
        <div className="text-sm opacity-90">{t("candidate")}: {candidate}</div>
        <div className="ml-auto flex items-center gap-4">
          <div className="text-sm"><span className="hanzi">{SECTION_ZH[sec.kind]}</span> · {t(sec.kind)}</div>
          <div className={`rounded px-3 py-1 font-mono text-lg font-bold text-white ${left <= 60 ? "bg-brand" : "bg-ink"}`} role="timer" data-testid="exam-timer">{clock(left)}</div>
        </div>
      </header>

      <ol className="flex bg-white text-sm shadow-sm" aria-label={t("sections")}>
        {exam.paper.sections.map((s, i) => (
          <li key={s.kind} className={`flex-1 border-b-4 px-3 py-2 text-center ${i === exam.sectionIndex ? "border-[#1f3a5f] font-bold" : i < exam.sectionIndex ? "border-line text-muted line-through" : "border-line text-muted"}`}>
            <span className="hanzi">{SECTION_ZH[s.kind]}</span> · {t(s.kind)} ({s.items.length} / {s.minutes}′)
          </li>
        ))}
      </ol>

      {saveFailed && <p role="alert" className="bg-brand px-4 py-1 text-center text-sm text-white">{t("saveFailed")}</p>}

      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 md:flex-row">
        <main className="card flex min-h-0 flex-1 flex-col">
          {sec.kind === "listening" && (
            <div className="flex flex-wrap items-center gap-3 border-b border-line p-2 text-sm">
              <span className="font-semibold">{t("recording")}</span>
              {/* The recording is the publisher's own file; the section has time for one full playback. */}
              <audio controls preload="metadata" src={file("audio.mp3")} className="h-9 min-w-0 flex-1" data-testid="official-audio" />
            </div>
          )}
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto bg-white p-2" data-testid="official-pages">
            {pageNames("page", info.pages).map((p, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={p} src={file(p)} alt={`${info.title} ${i + 1}/${info.pages}`} loading={i < 2 ? "eager" : "lazy"} className="mx-auto w-full max-w-4xl bg-white shadow" />
            ))}
          </div>
        </main>

        <aside className="card flex max-h-[45vh] shrink-0 flex-col gap-2 p-3 md:max-h-none md:w-80">
          <div className="text-sm font-bold">{t("sheet")} · {answered}/{sec.items.length}</div>
          <ol className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-1">
            {sec.items.map((q) => (
              <li key={q.number} className="flex items-start gap-2">
                <span className="w-8 shrink-0 pt-1 text-right text-sm font-bold">{q.number}</span>
                {q.sheet === "tf" && <div role="radiogroup" aria-label={t("answerForQuestion", { number: q.number })} className="flex gap-1.5">{bubble(q, "T", "✓")}{bubble(q, "F", "✗")}</div>}
                {q.sheet === "choice" && <div role="radiogroup" aria-label={t("answerForQuestion", { number: q.number })} className="flex flex-wrap gap-1.5">{[...(q.letters ?? "ABCD")].map((l) => bubble(q, l, l))}</div>}
                {q.sheet === "order" && <input className="input w-24 py-1 uppercase" maxLength={3} placeholder="ABC" {...typed(q, (v) => v.toUpperCase().replace(/[^A-C]/g, ""))} />}
                {q.sheet === "char" && <input className="input hanzi w-16 py-1 text-lg" maxLength={4} {...typed(q, (v) => v.trim())} />}
                {q.sheet === "text" && <textarea className="input hanzi min-h-16 flex-1 py-1" maxLength={2000} {...typed(q)} />}
              </li>
            ))}
          </ol>
          <button type="button" className="btn btn-primary" onClick={() => setConfirm(true)} data-testid="exam-close-section">
            {lastSection ? t("submit") : t("nextSection")}
          </button>
        </aside>
      </div>

      {confirm && (
        <div ref={confirmDialog} className="fixed inset-0 z-10 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby={confirmTitleId} aria-describedby={confirmDescriptionId}>
          <div className="card flex max-w-sm flex-col gap-4 p-5">
            <h2 id={confirmTitleId} className="font-semibold">{lastSection ? t("confirmSubmit") : t("confirmSection")}</h2>
            <p id={confirmDescriptionId} className="text-sm text-muted">{t("unanswered", { n: sec.items.length - answered })}</p>
            <div className="flex justify-end gap-3">
              <button ref={confirmCancelButton} type="button" className="btn btn-ghost" onClick={() => setConfirm(false)}>{t("cancel")}</button>
              <button type="button" className="btn btn-primary" onClick={closeSection} data-testid="exam-confirm">{t("confirm")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
