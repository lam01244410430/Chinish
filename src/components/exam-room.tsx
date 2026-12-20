"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, Flag, Volume2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExamRoomHeader, ExamRoomStatus, ExamScoreCards, ExamSheetProgress, ExamSubmit } from "@/components/exam-room-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { pickMeaning } from "@/i18n/locales";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { NORMAL_SPEECH_RATE, speak, voicesReady } from "@/lib/speech";
import type { ExamQuestion } from "@/server/exam-gen";
import type { ExamView } from "@/server/exams";
import type { Label } from "@/server/types";

const MAX_PLAYS = 2;
const FONT_SIZES = ["text-base", "text-lg", "text-xl"];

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

  if (error || !exam) return <ExamRoomStatus error={error} />;

  if (exam.status === "submitted") {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-5" data-testid="exam-result">
        <h1 className="text-ds-display font-extrabold">{t("resultTitle", { standard: exam.standard, level: exam.level })}</h1>
        <p className="text-sm text-ds-muted">{t("generatedNote")}</p>
        <ExamScoreCards result={exam.result} />
        <h2 className="text-ds-title font-bold">{t("review")}</h2>
        <ol className="flex flex-col gap-2">
          {numbered.map((q) => {
            const key = exam.keys[q.number];
            const mine = exam.answers[q.number] ?? "";
            const show = (v: string) => (q.options ? `${v}. ${text(q.options.find((o) => o.id === v)?.label)}` : v === "T" ? t("trueMark") : v === "F" ? t("falseMark") : v);
            return (
              <li key={q.number}>
                <Card className="wrap-anywhere flex flex-wrap items-baseline gap-x-4 gap-y-1 p-3 text-sm">
                <span className="w-8 font-bold">{q.number}</span>
                <span className="font-hanzi text-ds-body">{q.audioText ?? q.hanzi ?? q.pinyin ?? q.words?.join(" ")}</span>
                {q.meaning && <span className="text-ds-muted">{text(q.meaning)}</span>}
                {key === undefined ? (
                  <span className="basis-full whitespace-pre-wrap text-ds-muted">{mine || t("blank")}</span>
                ) : (
                  <>
                    <Badge variant={mine === key ? "success" : "destructive"}>{mine ? show(mine) : t("blank")}</Badge>
                    {mine !== key && <span className="text-ds-success">{t("correctIs")} {show(key)}</span>}
                  </>
                )}
                </Card>
              </li>
            );
          })}
        </ol>
        <Button asChild className="self-start"><Link href="/exam">{t("back")}</Link></Button>
      </div>
    );
  }

  const q = question!;
  const sec = section!;
  const value = answers[q.number] ?? "";
  const lastSection = exam.sectionIndex === exam.paper.sections.length - 1;
  const tf = [{ id: "T", label: t("trueAnswer") }, { id: "F", label: t("falseAnswer") }];
  const answered = sec.items.filter((i) => (answers[i.number] ?? "").trim()).length;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-ds-paper text-ink" data-testid="exam-room">
      <ExamRoomHeader exam={exam} title={<>{t("examHeading", { level: exam.level })} <span className="font-normal text-ds-muted">· {exam.standard}</span></>} candidate={candidate} left={left}
        tools={<Button variant="outline" size="icon" onClick={() => setFont((f) => (f + 1) % FONT_SIZES.length)} aria-label={t("fontSize")}>{t("fontControl")}</Button>} />

      {saveFailed && <p role="alert" className="bg-ds-destructive-soft px-4 py-2 text-center text-sm text-ds-destructive">{t("saveFailed")}</p>}

      <div className="mx-auto grid min-h-0 w-full max-w-7xl flex-1 grid-rows-[minmax(0,1fr)_auto] gap-3 p-3 sm:p-5 landscape:min-[600px]:max-md:grid-cols-[minmax(0,1fr)_15rem] landscape:min-[600px]:max-md:grid-rows-1 md:grid-cols-[minmax(0,1fr)_18rem] md:grid-rows-1">
        <section aria-labelledby="exam-task" className="min-h-0 min-w-0">
          <Card className={cn("flex h-full flex-col gap-4 overflow-y-auto p-4 sm:gap-5 sm:p-6", FONT_SIZES[font])}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge data-testid="exam-number">{q.number}</Badge>
              <span className="text-ds-caption font-semibold text-ds-muted">{t("questionProgress", { current: at + 1, total: sec.items.length })}</span>
            </div>
            <Button variant={flags.has(q.number) ? "secondary" : "outline"} size="sm"
              className={cn(flags.has(q.number) && "bg-ds-warning-soft text-ds-warning")}
              aria-pressed={flags.has(q.number)}
              onClick={() => setFlags((f) => { const n = new Set(f); if (n.has(q.number)) n.delete(q.number); else n.add(q.number); return n; })}>
              <Flag className="size-4" fill={flags.has(q.number) ? "currentColor" : "none"} aria-hidden /> {t("flag")}
            </Button>
          </div>
          <h2 id="exam-task" className="text-lg font-extrabold">{t(`task.${q.type}`)}</h2>

          {q.audioText && (voice ? (
            <Button variant="outline" className="self-start border-ds-info/25 bg-ds-info-soft text-ds-info" disabled={(plays[q.number] ?? 0) >= MAX_PLAYS} onClick={() => play(q)}>
              <Volume2 size={18} aria-hidden /> {t("play", { left: MAX_PLAYS - (plays[q.number] ?? 0) })}
            </Button>
          ) : (
            <p className="rounded-ds-control bg-ds-warning-soft p-3 text-sm text-ds-warning">{t("noVoice")} <span className="font-bold">{q.pinyin}</span></p>
          ))}
          {q.hanzi && <div className="wrap-anywhere font-hanzi text-5xl font-bold">{q.hanzi}</div>}
          {q.type !== "l_tf" && q.type !== "l_hanzi" && q.type !== "l_meaning" && q.pinyin && <div className="text-xl">{q.pinyin}</div>}
          {q.meaning && <div className="text-xl font-semibold">{text(q.meaning)}</div>}
          {q.words && <div className="font-hanzi flex flex-wrap gap-2">{q.words.map((w, i) => <Badge key={i} variant="outline" className="text-ds-body">{w}</Badge>)}</div>}

          {(q.type === "l_tf" || q.type === "r_tf") && (
            <div className="grid grid-cols-2 gap-3 sm:max-w-xs" role="radiogroup" aria-label={t(`task.${q.type}`)}>
              {tf.map((o) => (
                <Button key={o.id} role="radio" variant="outline" aria-checked={value === o.id} data-testid={`exam-opt-${o.id}`} onClick={() => choose(q.number, o.id)}
                  className="font-hanzi py-2 text-xl aria-checked:border-ds-info aria-checked:bg-ds-info-soft aria-checked:text-ds-info">{o.label}</Button>
              ))}
            </div>
          )}
          {q.options && (
            <div className="flex flex-col gap-2" role="radiogroup" aria-label={t(`task.${q.type}`)}>
              {q.options.map((o) => (
                <Button key={o.id} role="radio" variant="outline" aria-checked={value === o.id} data-testid={`exam-opt-${o.id}`} onClick={() => choose(q.number, o.id)}
                  className="group justify-start py-2 text-start text-[length:inherit] aria-checked:border-ds-info aria-checked:bg-ds-info-soft">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full border border-ds-line bg-ds-paper text-sm font-bold group-aria-checked:border-ds-info group-aria-checked:bg-ds-surface group-aria-checked:text-ds-info">{o.id}</span>
                  <span className={cn("wrap-anywhere min-w-0", o.label.zh && "font-hanzi text-2xl")}>{text(o.label)}</span>
                </Button>
              ))}
            </div>
          )}
          {q.type === "w_hanzi" && (
            <Input className="font-hanzi max-w-xs text-2xl" lang="zh" autoComplete="off" value={value} aria-label={t("task.w_hanzi")} data-testid="exam-input"
              onChange={(e) => { draft.current = true; setAnswers((a) => ({ ...a, [q.number]: e.target.value })); }} onBlur={(e) => save(q.number, e.target.value)} />
          )}
          {q.type === "w_essay" && (
            <>
              <Textarea className="font-hanzi min-h-48 text-lg" lang="zh" maxLength={2000} value={value} aria-label={t("task.w_essay")}
                onChange={(e) => { draft.current = true; setAnswers((a) => ({ ...a, [q.number]: e.target.value })); }} onBlur={(e) => save(q.number, e.target.value)} />
              <div className="text-sm text-ds-muted">{t("chars", { n: [...value.replace(/\s/g, "")].length })}</div>
            </>
          )}

          <div className="mt-auto flex flex-wrap justify-between gap-2 border-t border-ds-line pt-3">
            <Button variant="outline" disabled={at === 0} onClick={() => setAt(at - 1)}><ArrowLeft className="size-4" aria-hidden />{t("prev")}</Button>
            <Button variant="secondary" disabled={at >= sec.items.length - 1} onClick={() => setAt(at + 1)} data-testid="exam-next">{t("next")} <ArrowRight className="size-4" aria-hidden /></Button>
          </div>
          </Card>
        </section>

        <aside className="min-h-0 min-w-0">
          <Card className="flex h-full flex-col gap-2.5 p-3 md:gap-4 md:p-4">
          <ExamSheetProgress answered={answered} total={sec.items.length} />
          <div className="grid max-h-26 min-h-0 grid-cols-6 content-start gap-1 overflow-y-auto p-0.5 landscape:min-[600px]:max-md:max-h-none landscape:min-[600px]:max-md:grid-cols-5 md:max-h-none md:grid-cols-5">
            {sec.items.map((i, idx) => {
              const done = Boolean((answers[i.number] ?? "").trim());
              return (
                <Button key={i.number} variant="outline" size="icon" onClick={() => setAt(idx)} aria-current={idx === at ? "true" : undefined}
                  aria-label={`${i.number}${done ? ` ${t("answered")}` : ""}${flags.has(i.number) ? ` ${t("flag")}` : ""}`}
                  className={cn("relative w-full text-sm", done && "border-ds-success/30 bg-ds-success-soft text-ds-success hover:bg-ds-success-soft/70", idx === at && "ring-2 ring-ds-info ring-inset")}>
                  {i.number}
                  {flags.has(i.number) && <Flag className="absolute end-1 top-1 size-2.5 fill-current text-ds-warning" aria-hidden />}
                </Button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-3 text-ds-caption text-ds-muted">
            <span><span className="me-1 inline-block size-2.5 rounded-sm border border-ds-success bg-ds-success-soft" aria-hidden />{t("answered")}</span>
            <span><Flag className="me-1 inline-block size-3 fill-current text-ds-warning" aria-hidden />{t("flag")}</span>
          </div>
          <ExamSubmit open={confirm !== null} onOpenChange={(open) => setConfirm(open ? (lastSection ? "submit" : "section") : null)}
            last={lastSection} unanswered={sec.items.length - answered} onConfirm={closeSection} />
          </Card>
        </aside>
      </div>
    </div>
  );
}
