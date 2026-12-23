"use client";

import Link from "next/link";
import { Flag, Volume2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { pickMeaning } from "@/i18n/locales";
import { api } from "@/lib/api";
import { NORMAL_SPEECH_RATE, speak, voicesReady } from "@/lib/speech";
import type { ExamQuestion } from "@/server/exam-gen";
import type { ExamView } from "@/server/exams";
import type { Label } from "@/server/types";
import { useDialogFocusTrap } from "./use-dialog-focus-trap";

const MAX_PLAYS = 2;
const FONT_SIZES = ["text-base", "text-lg", "text-xl"];
const SECTION_ZH = { listening: "听力", reading: "阅读", writing: "书写" } as const;
const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export function ExamRoom({ attemptId, candidate }: { attemptId: string; candidate: string }) {
  const t = useTranslations("exam");
  const locale = useLocale();
  const text = useCallback((l?: Label) => (l ? (l.zh ?? pickMeaning(locale, l.en, l.vi)) : ""), [locale]);

  const [exam, setExam] = useState<ExamView | null>(null);
  const [error, setError] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flags, setFlags] = useState<Set<number>>(new Set());
  const [at, setAt] = useState(0);
  const [left, setLeft] = useState(0);
  const [font, setFont] = useState(0);
  const [confirm, setConfirm] = useState<"section" | "submit" | null>(null);
  const [voice, setVoice] = useState(true);
  const [plays, setPlays] = useState<Record<number, number>>({});
  const [saveFailed, setSaveFailed] = useState(false);
  const deadline = useRef(0);
  const confirmDialog = useRef<HTMLDivElement>(null);
  const confirmCancelButton = useRef<HTMLButtonElement>(null);
  const confirmTitleId = useId();
  const confirmDescriptionId = useId();
  const playCount = useRef<Record<number, number>>({});
  const draft = useRef(false);
  const live = useRef<{ answers: Record<string, string>; items: ExamQuestion[] }>({ answers: {}, items: [] });

  const apply = useCallback((e: ExamView) => {
    setExam(e);
    // Answers typed but not yet saved stay on screen.
    setAnswers((prev) => ({ ...e.answers, ...prev }));
    if (e.status === "running") {
      deadline.current = Date.now() + e.secondsLeft * 1000;
      setLeft(e.secondsLeft);
      setAt(0);
    }
    // A dialog opened for the previous section must not act on this one.
    setConfirm(null);
  }, []);

  /** Sends every answer of the open section, including text still being typed. */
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

  // Plays already used survive a reload of the room.
  const playsKey = `exam-plays-${attemptId}`;
  useEffect(() => {
    try {
      playCount.current = JSON.parse(sessionStorage.getItem(playsKey) ?? "{}");
      setPlays({ ...playCount.current });
    } catch {}
  }, [playsKey]);

  useEffect(() => {
    void refresh();
    void voicesReady().then(setVoice);
  }, [refresh]);

  useDialogFocusTrap({
    open: confirm !== null,
    dialogRef: confirmDialog,
    initialFocusRef: confirmCancelButton,
    onClose: () => setConfirm(null),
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
        // The server accepts answers for a few seconds past the deadline, so text in a focused field is kept.
        void flush().catch(() => undefined).then(refresh);
      }
    }, 500);
    return () => clearInterval(id);
  }, [sectionIndex, refresh, flush]);

  const section = running ? running.paper.sections[running.sectionIndex]! : null;
  const question = section?.items[Math.min(at, section.items.length - 1)] ?? null;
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

  const play = useCallback((q: ExamQuestion) => {
    if (!q.audioText) return;
    const used = playCount.current[q.number] ?? 0;
    if (used >= MAX_PLAYS) return;
    // A play counts once it is heard: browsers can block speech that no tap started.
    const heard = () => {
      playCount.current[q.number] = used + 1;
      setPlays({ ...playCount.current });
      sessionStorage.setItem(playsKey, JSON.stringify(playCount.current));
    };
    if (!speak(q.audioText, NORMAL_SPEECH_RATE, heard)) setVoice(false);
  }, [playsKey]);

  // Audio starts by itself when a listening question opens, as in the test room.
  const questionNumber = question?.number;
  useEffect(() => {
    if (question && section?.kind === "listening" && voice && !plays[question.number]) play(question);
    // Only a change of question triggers playback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questionNumber, voice]);

  const save = useCallback(
    (number: number, value: string) => {
      api(`/api/exams/${attemptId}/answer`, { body: { answers: { [number]: value } } }).then(
        () => setSaveFailed(false),
        () => setSaveFailed(true),
      );
    },
    [attemptId],
  );
  const choose = (number: number, value: string) => {
    setAnswers((a) => ({ ...a, [number]: value }));
    save(number, value);
  };

  const closeSection = async () => {
    if (!running) return;
    setConfirm(null);
    window.speechSynthesis?.cancel();
    const last = running.sectionIndex === running.paper.sections.length - 1;
    try {
      // Push every answer of this section once more, so a save that failed earlier is not lost.
      await flush();
      apply(await api<ExamView>(last ? `/api/exams/${attemptId}/submit` : `/api/exams/${attemptId}/section`, last ? { method: "POST" } : { body: { from: running.sectionIndex } }));
    } catch {
      setSaveFailed(true);
    }
  };

  const numbered = useMemo(() => exam?.paper.sections.flatMap((s) => s.items) ?? [], [exam]);

  if (error) return <p className="card p-6 text-center" role="alert">{t("loadFailed")}</p>;
  if (!exam) return <p className="p-10 text-center text-muted">{t("loading")}</p>;

  if (exam.status === "submitted") {
    const correct = exam.result.reduce((n, r) => n + r.correct, 0);
    const total = exam.result.reduce((n, r) => n + r.total, 0);
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-5" data-testid="exam-result">
        <h1 className="text-2xl font-extrabold">{t("resultTitle", { standard: exam.standard, level: exam.level })}</h1>
        <p className="text-sm text-muted">{t("generatedNote")}</p>
        <div className="grid gap-3 sm:grid-cols-4">
          {exam.result.map((r) => (
            <div key={r.kind} className="card p-4 text-center">
              <div className="text-sm text-muted"><span className="hanzi">{SECTION_ZH[r.kind]}</span> · {t(r.kind)}</div>
              <div className="text-2xl font-extrabold">{r.total ? `${r.correct}/${r.total}` : "–"}</div>
              {r.ungraded > 0 && <div className="text-xs text-muted">{t("ungraded", { n: r.ungraded })}</div>}
            </div>
          ))}
          <div className="card border-brand p-4 text-center">
            <div className="text-sm text-muted">{t("total")}</div>
            <div className="text-2xl font-extrabold text-brand" data-testid="exam-total">{correct}/{total}</div>
            <div className="text-xs text-muted">{total ? Math.round((correct / total) * 100) : 0}%</div>
          </div>
        </div>
        <h2 className="text-lg font-bold">{t("review")}</h2>
        <ol className="flex flex-col gap-2">
          {numbered.map((q) => {
            const key = exam.keys[q.number];
            const mine = exam.answers[q.number] ?? "";
            const show = (v: string) => (q.options ? `${v}. ${text(q.options.find((o) => o.id === v)?.label)}` : v === "T" ? "对" : v === "F" ? "错" : v);
            return (
              <li key={q.number} className="card flex flex-wrap items-baseline gap-x-4 gap-y-1 p-3 text-sm">
                <span className="w-8 font-bold">{q.number}</span>
                <span className="hanzi text-base">{q.audioText ?? q.hanzi ?? q.pinyin ?? q.words?.join(" ")}</span>
                {q.meaning && <span className="text-muted">{text(q.meaning)}</span>}
                {key === undefined ? (
                  <span className="basis-full whitespace-pre-wrap text-muted">{mine || t("blank")}</span>
                ) : (
                  <>
                    <span className={mine === key ? "font-semibold text-jade" : "font-semibold text-brand"}>{mine ? show(mine) : t("blank")}</span>
                    {mine !== key && <span className="text-jade">{t("correctIs")} {show(key)}</span>}
                  </>
                )}
              </li>
            );
          })}
        </ol>
        <Link href="/exam" className="btn btn-primary self-start">{t("back")}</Link>
      </div>
    );
  }

  const q = question!;
  const sec = section!;
  const value = answers[q.number] ?? "";
  const lastSection = exam.sectionIndex === exam.paper.sections.length - 1;
  const tf = [{ id: "T", label: "对 ✓" }, { id: "F", label: "错 ✗" }];
  const answered = sec.items.filter((i) => (answers[i.number] ?? "").trim()).length;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-page text-ink" data-testid="exam-room">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-line bg-white px-4 py-2 text-ink">
        <div className="font-bold"><span className="hanzi">汉语水平考试</span> HSK {exam.level} <span className="text-xs font-normal opacity-80">({exam.standard} · {t("mock")})</span></div>
        <div className="text-sm opacity-90">{t("candidate")}: {candidate}</div>
        <div className="ml-auto flex items-center gap-4">
          <button type="button" className="rounded border border-line px-2 py-0.5 text-sm" onClick={() => setFont((f) => (f + 1) % FONT_SIZES.length)} aria-label={t("fontSize")}>A±</button>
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

      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 md:flex-row landscape:flex-row">
        <main className={`card flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5 ${FONT_SIZES[font]}`}>
          <div className="flex items-center gap-3">
            <span className="rounded bg-[#1f3a5f] px-2.5 py-1 text-sm font-bold text-white" data-testid="exam-number">{q.number}</span>
            <span className="text-sm text-muted">{t(`task.${q.type}`)}</span>
            <button type="button" className={`ml-auto flex items-center gap-1 rounded border px-2 py-1 text-sm ${flags.has(q.number) ? "border-gold bg-gold/20" : "border-line"}`}
              aria-pressed={flags.has(q.number)}
              onClick={() => setFlags((f) => { const n = new Set(f); if (n.has(q.number)) n.delete(q.number); else n.add(q.number); return n; })}>
              <Flag size={14} aria-hidden /> {t("flag")}
            </button>
          </div>

          {q.audioText && (voice ? (
            <button type="button" className="btn btn-ghost self-start" disabled={(plays[q.number] ?? 0) >= MAX_PLAYS} onClick={() => play(q)}>
              <Volume2 size={18} aria-hidden /> {t("play", { left: MAX_PLAYS - (plays[q.number] ?? 0) })}
            </button>
          ) : (
            <p className="rounded-lg bg-gold/15 p-3 text-sm">{t("noVoice")} <span className="text-lg font-bold">{q.pinyin}</span></p>
          ))}
          {q.hanzi && <div className="hanzi text-5xl font-bold">{q.hanzi}</div>}
          {q.type !== "l_tf" && q.type !== "l_hanzi" && q.type !== "l_meaning" && q.pinyin && <div className="text-xl">{q.pinyin}</div>}
          {q.meaning && <div className="text-xl font-semibold">{text(q.meaning)}</div>}
          {q.words && <div className="hanzi flex flex-wrap gap-2 text-2xl">{q.words.map((w, i) => <span key={i} className="rounded border border-line px-2 py-1">{w}</span>)}</div>}

          {(q.type === "l_tf" || q.type === "r_tf") && (
            <div className="flex gap-3" role="radiogroup" aria-label={t("answerForQuestion", { number: q.number })}>
              {tf.map((o) => (
                <button key={o.id} type="button" role="radio" aria-checked={value === o.id} data-testid={`exam-opt-${o.id}`} onClick={() => choose(q.number, o.id)}
                  className={`hanzi rounded-xl border-2 px-6 py-3 text-xl font-bold ${value === o.id ? "border-[#1f3a5f] bg-[#1f3a5f] text-white" : "border-line bg-white"}`}>{o.label}</button>
              ))}
            </div>
          )}
          {q.options && (
            <div className="flex flex-col gap-2" role="radiogroup" aria-label={t("answerForQuestion", { number: q.number })}>
              {q.options.map((o) => (
                <button key={o.id} type="button" role="radio" aria-checked={value === o.id} data-testid={`exam-opt-${o.id}`} onClick={() => choose(q.number, o.id)}
                  className={`flex items-center gap-3 rounded-xl border-2 px-4 py-3 text-left ${value === o.id ? "border-[#1f3a5f] bg-[#e3ebf6]" : "border-line bg-white"}`}>
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-sm font-bold ${value === o.id ? "border-[#1f3a5f] bg-[#1f3a5f] text-white" : "border-muted"}`}>{o.id}</span>
                  <span className={o.label.zh ? "hanzi text-2xl" : ""}>{text(o.label)}</span>
                </button>
              ))}
            </div>
          )}
          {q.type === "w_hanzi" && (
            <input className="input hanzi max-w-xs text-2xl" lang="zh" autoComplete="off" value={value} aria-label={t("task.w_hanzi")} data-testid="exam-input"
              onChange={(e) => { draft.current = true; setAnswers((a) => ({ ...a, [q.number]: e.target.value })); }} onBlur={(e) => save(q.number, e.target.value)} />
          )}
          {q.type === "w_essay" && (
            <>
              <textarea className="input hanzi min-h-48 text-lg" lang="zh" maxLength={2000} value={value} aria-label={t("task.w_essay")}
                onChange={(e) => { draft.current = true; setAnswers((a) => ({ ...a, [q.number]: e.target.value })); }} onBlur={(e) => save(q.number, e.target.value)} />
              <div className="text-sm text-muted">{t("chars", { n: [...value.replace(/\s/g, "")].length })}</div>
            </>
          )}

          <div className="mt-auto flex gap-3 pt-4">
            <button type="button" className="btn btn-ghost" disabled={at === 0} onClick={() => setAt(at - 1)}>← {t("prev")}</button>
            <button type="button" className="btn btn-ghost" disabled={at >= sec.items.length - 1} onClick={() => setAt(at + 1)} data-testid="exam-next">{t("next")} →</button>
          </div>
        </main>

        <aside className="card flex shrink-0 flex-col gap-3 overflow-y-auto p-3 md:w-64 landscape:w-64">
          <div className="text-sm font-bold">{t("sheet")} · {answered}/{sec.items.length}</div>
          <div className="grid max-h-40 grid-cols-8 gap-1 overflow-y-auto md:max-h-none md:grid-cols-5 landscape:max-h-none landscape:shrink-0 landscape:grid-cols-5">
            {sec.items.map((i, idx) => {
              const done = Boolean((answers[i.number] ?? "").trim());
              return (
                <button key={i.number} type="button" onClick={() => setAt(idx)} aria-current={idx === at ? "true" : undefined}
                  aria-label={`${i.number}${done ? ` ${t("answered")}` : ""}${flags.has(i.number) ? ` ${t("flag")}` : ""}`}
                  className={`relative h-9 rounded border text-sm font-semibold ${idx === at ? "ring-2 ring-[#1f3a5f]" : ""} ${done ? "border-jade bg-jade text-white" : "border-line bg-white"}`}>
                  {i.number}
                  {flags.has(i.number) && <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-gold" />}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-3 text-xs text-muted">
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-jade" />{t("answered")}</span>
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-gold" />{t("flag")}</span>
          </div>
          <button type="button" className="btn btn-primary mt-auto" onClick={() => setConfirm(lastSection ? "submit" : "section")} data-testid="exam-close-section">
            {lastSection ? t("submit") : t("nextSection")}
          </button>
        </aside>
      </div>

      {confirm && (
        <div ref={confirmDialog} className="fixed inset-0 z-10 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby={confirmTitleId} aria-describedby={confirmDescriptionId}>
          <div className="card flex max-w-sm flex-col gap-4 p-5">
            <h2 id={confirmTitleId} className="font-semibold">{confirm === "submit" ? t("confirmSubmit") : t("confirmSection")}</h2>
            <p id={confirmDescriptionId} className="text-sm text-muted">{t("unanswered", { n: sec.items.length - answered })}</p>
            <div className="flex justify-end gap-3">
              <button ref={confirmCancelButton} type="button" className="btn btn-ghost" onClick={() => setConfirm(null)}>{t("cancel")}</button>
              <button type="button" className="btn btn-primary" onClick={closeSection} data-testid="exam-confirm">{t("confirm")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
