"use client";

import { Check, Flame, Volume2, X } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { pickMeaning } from "@/i18n/locales";
import { api } from "@/lib/api";
import { sfx } from "@/lib/sfx";
import { speak, voicesReady } from "@/lib/speech";
import type { Answer, Exercise, Label, MatchingExercise } from "@/server/types";
import { Confetti } from "./confetti";
import { HanziStroke } from "./hanzi-stroke";
import { LessonFeedback } from "./lesson-feedback";
import { SpeechSpeed, useSpeechRate } from "./speech-speed";

type LessonWord = { id: string; simplified: string; pinyin: string; meaningEn: string | null; meaningVi: string | null };
type Started = { attemptId: string; words: LessonWord[]; exercises: Exercise[] };
type Feedback = { correct: boolean; correctAnswer: string | Record<string, string> };
type Result = { score: number; correct: number; total: number; passed: boolean; xpEarned: number; nextLessonId: string | null };

const PAIR_COLORS = ["bg-sky-100 border-sky-400", "bg-violet-100 border-violet-400", "bg-amber-100 border-amber-400", "bg-teal-100 border-teal-400"];

export function LessonPlayer({ lessonId }: { lessonId: string }) {
  const t = useTranslations("lesson");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const labelText = useCallback((l: Label) => l.zh ?? pickMeaning(locale, l.en, l.vi), [locale]);

  const [data, setData] = useState<Started | null>(null);
  const [error, setError] = useState(false);
  const [phase, setPhase] = useState<"intro" | "quiz" | "result">("intro");
  const [introAt, setIntroAt] = useState(0);
  const [queue, setQueue] = useState<number[]>([]);
  const [retrying, setRetrying] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const [pairs, setPairs] = useState<Record<string, string>>({});
  const [activeLeft, setActiveLeft] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [missed, setMissed] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [hasVoice, setHasVoice] = useState(true);
  const [speechRate, selectSpeechRate] = useSpeechRate();
  const firstHeard = useRef(new Set<string>());
  const keys = useRef(new Map<number, Feedback["correctAnswer"]>());
  const wrongOnce = useRef<number[]>([]);

  const load = useCallback(() => {
    setError(false);
    setData(null);
    api<Started>(`/api/lessons/${lessonId}/start`, { method: "POST" })
      .then((d) => {
        keys.current = new Map();
        firstHeard.current = new Set();
        wrongOnce.current = [];
        setData(d);
        setQueue(d.exercises.map((e) => e.index));
        setPhase("intro");
        setIntroAt(0);
        setRetrying(false);
        setCombo(0);
        setBestCombo(0);
        setMissed(0);
        setResult(null);
        setFeedback(null);
        setChoice(null);
        setPairs({});
      })
      .catch(() => setError(true));
  }, [lessonId]);

  useEffect(load, [load]);
  useEffect(() => void voicesReady().then(setHasVoice), []);

  const current = data && queue.length ? data.exercises[queue[0]!] : null;
  const introWord = data?.words[introAt];

  useEffect(() => {
    if (phase !== "intro" || !introWord) return;
    const key = `intro:${introWord.id}`;
    if (firstHeard.current.has(key)) return;
    let cancelled = false;
    void voicesReady().then((ready) => {
      if (cancelled || firstHeard.current.has(key)) return;
      firstHeard.current.add(key);
      setHasVoice(ready && speak(introWord.simplified, 0.6));
    });
    return () => { cancelled = true; };
  }, [phase, introWord]);
  useEffect(() => {
    if (phase !== "quiz" || current?.type !== "listening" || !current.prompt.audioText) return;
    const key = `question:${current.index}`;
    if (firstHeard.current.has(key)) return;
    let cancelled = false;
    void voicesReady().then((ready) => {
      if (cancelled || firstHeard.current.has(key)) return;
      firstHeard.current.add(key);
      setHasVoice(ready && speak(current.prompt.audioText!, 0.6));
    });
    return () => { cancelled = true; };
  }, [phase, current]);

  async function finish(attemptId: string) {
    setBusy(true);
    try {
      const r = await api<Result>(`/api/lessons/${lessonId}/submit`, { body: { attemptId } });
      setResult(r);
      setPhase("result");
      if (r.passed) sfx("win");
      router.refresh();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    if (!data || !current) return;
    const answer: Answer = current.type === "matching" ? pairs : (choice ?? "");
    setBusy(true);
    try {
      let fb: Feedback;
      const known = keys.current.get(current.index);
      if (known !== undefined) {
        // Retry round: graded locally; the server keeps the first answer for the score.
        const correct = typeof known === "string" ? answer === known : Object.entries(known).every(([l, r]) => (answer as Record<string, string>)[l] === r);
        fb = { correct, correctAnswer: known };
      } else {
        fb = await api<Feedback>(`/api/lessons/${lessonId}/answer`, { body: { attemptId: data.attemptId, exerciseIndex: current.index, answer } });
        keys.current.set(current.index, fb.correctAnswer);
        if (!fb.correct) setMissed((m) => m + 1);
      }
      setFeedback(fb);
      sfx(fb.correct ? "correct" : "wrong");
      if (fb.correct) {
        const c = combo + 1;
        setCombo(c);
        setBestCombo((b) => Math.max(b, c));
      } else {
        setCombo(0);
        wrongOnce.current.push(current.index);
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  function next() {
    if (!data) return;
    const rest = queue.slice(1);
    setFeedback(null);
    setChoice(null);
    setPairs({});
    setActiveLeft(null);
    if (rest.length) return setQueue(rest);
    if (wrongOnce.current.length) {
      // Missed questions come back until answered correctly (errorful learning + immediate correction).
      setQueue([...new Set(wrongOnce.current)]);
      wrongOnce.current = [];
      setRetrying(true);
      return;
    }
    setQueue([]);
    void finish(data.attemptId);
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-4 py-24 text-center" role="alert">
        <p className="font-bold">{t("loadError")}</p>
        <div className="flex gap-3">
          <button type="button" className="btn btn-primary" onClick={load}>{tc("retry")}</button>
          <Link href="/learn" className="btn btn-ghost">{t("backToPath")}</Link>
        </div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex flex-col items-center gap-3 py-24 text-muted" role="status">
        <span className="h-8 w-8 animate-spin rounded-full border-4 border-line border-t-brand" aria-hidden />
        {tc("loading")}
      </div>
    );
  }

  if (phase === "result" && result) {
    const pct = Math.round(result.score * 100);
    const starCount = result.score >= 1 ? 3 : result.score >= 0.9 ? 2 : result.score >= 0.8 ? 1 : 0;
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-5 py-8 text-center" data-testid="lesson-result" data-passed={result.passed}>
        {result.passed && <Confetti />}
        <div className={`animate-pop flex h-28 w-28 items-center justify-center rounded-full text-4xl font-extrabold text-white ${result.passed ? "bg-jade" : "bg-slate-400"}`}>{pct}%</div>
        <p className="text-3xl" aria-label={`${starCount}/3`} role="img">{"★".repeat(starCount).padEnd(3, "☆")}</p>
        <h1 className="text-2xl font-extrabold">{result.passed ? t("passed") : t("failed")}</h1>
        {!result.passed && <p className="text-muted">{t("failedDesc")}</p>}
        <div className="grid w-full grid-cols-3 gap-3">
          {[
            [t("score"), `${result.correct}/${result.total}`],
            [t("xp"), `+${result.xpEarned}`],
            [t("bestCombo"), String(bestCombo)],
          ].map(([label, value]) => (
            <div key={label} className="card animate-rise p-3">
              <p className="text-xl font-extrabold">{value}</p>
              <p className="text-xs text-muted">{label}</p>
            </div>
          ))}
        </div>
        {missed > 0 && <p className="text-sm text-muted">{t("addedToReview", { n: missed })}</p>}
        <div className="flex w-full flex-col gap-3">
          {result.passed && result.nextLessonId && <a href={`/learn/lesson/${result.nextLessonId}`} className="btn btn-jade py-3 text-base">{t("nextLesson")}</a>}
          <button type="button" className={`btn py-3 text-base ${result.passed ? "btn-ghost" : "btn-primary"}`} onClick={load}>{t("retry")}</button>
          <a href="/learn" className="btn btn-ghost py-3 text-base">{t("backToPath")}</a>
        </div>
      </div>
    );
  }

  const total = data.exercises.length;
  const done = retrying ? total : total - queue.length + (feedback ? 1 : 0);
  const progressPct = phase === "intro" ? 0 : Math.round((done / total) * 100);

  const top = (
    <div className="relative z-[60] mb-6 flex items-center gap-3 rounded-xl bg-paper">
      <Link href="/learn" aria-label={t("quit")} className="text-muted hover:text-ink"><X size={24} /></Link>
      <div className="h-3 flex-1 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-jade transition-all duration-300" style={{ width: `${progressPct}%` }} />
      </div>
      {combo >= 2 && (
        <span className="animate-pop flex items-center gap-1 text-sm font-extrabold text-orange-500" key={combo} title={t("combo", { n: combo })}>
          <Flame size={18} />{combo}
        </span>
      )}
    </div>
  );

  if (phase === "intro" && introWord) {
    const last = introAt === data.words.length - 1;
    const chars = [...introWord.simplified].slice(0, 3);
    return (
      <div className="mx-auto max-w-xl" data-testid="lesson-intro">
        {top}
        <div className="mb-4 flex items-baseline justify-between">
          <h1 className="text-xl font-extrabold">{t("introTitle")} <span className="text-sm font-semibold text-muted">{introAt + 1}/{data.words.length}</span></h1>
          <button type="button" className="text-sm font-semibold text-brand" onClick={() => setPhase("quiz")}>{t("skip")}</button>
        </div>
        <div key={introWord.id} className="card animate-rise flex flex-col items-center gap-3 p-6 text-center">
          <p className="hanzi text-6xl font-medium" lang="zh-Hans">{introWord.simplified}</p>
          <div className="flex flex-wrap items-center justify-center gap-2 text-xl font-semibold text-brand">
            {introWord.pinyin}
            <button type="button" aria-label={t("play")} onClick={() => setHasVoice(speak(introWord.simplified, speechRate))} className="rounded-full bg-brand-soft p-2 text-brand hover:bg-brand hover:text-white"><Volume2 size={18} /></button>
            <SpeechSpeed rate={speechRate} onChange={selectSpeechRate} />
          </div>
          {!hasVoice && <p className="text-sm text-muted">{t("listenFallback")} {introWord.pinyin}</p>}
          <p className="text-lg">{pickMeaning(locale, introWord.meaningEn, introWord.meaningVi)}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            {chars.map((c, i) => <HanziStroke key={`${c}${i}`} char={c} size={120} autoAnimate={i === 0} />)}
          </div>
        </div>
        <p className="mt-3 text-center text-sm text-muted">{t("introSub")}</p>
        <button type="button" className="btn btn-jade mt-4 w-full py-3 text-base" onClick={() => (last ? setPhase("quiz") : setIntroAt(introAt + 1))}>
          {last ? t("continue") : t("next")}
        </button>
      </div>
    );
  }

  if (!current) {
    return <div className="py-24 text-center text-muted" role="status">{tc("loading")}</div>;
  }

  const canCheck = current.type === "matching" ? Object.keys(pairs).length === current.left.length : choice != null;
  const correctId = feedback && typeof feedback.correctAnswer === "string" ? feedback.correctAnswer : null;
  const correctLabel = correctId && current.type !== "matching" ? current.options.find((o) => o.id === correctId) : null;

  return (
    <div className="mx-auto max-w-xl pb-40" data-testid="lesson-quiz" data-type={current.type} data-index={current.index}>
      {top}
      <div className="mb-1 flex items-center gap-2">
        {retrying && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">{t("retryRound")}</span>}
        {current.type !== "matching" && current.review && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-bold text-sky-800">{t("reviewTag")}</span>}
      </div>
      <h1 className="mb-5 text-xl font-extrabold">{t(`q_${current.type}`)}</h1>

      {current.type === "matching" ? (
        <Matching ex={current} pairs={pairs} activeLeft={activeLeft} locked={Boolean(feedback)} labelText={labelText}
          onLeft={(id) => { sfx("tap"); setActiveLeft(id); }}
          onRight={(id) => {
            if (!activeLeft) return;
            sfx("tap");
            const nextPairs = Object.fromEntries(Object.entries(pairs).filter(([l, r]) => l !== activeLeft && r !== id));
            setPairs({ ...nextPairs, [activeLeft]: id });
            setActiveLeft(null);
          }}
        />
      ) : (
        <div key={`${current.index}-${retrying}`} className="animate-rise">
          <div className="card mb-5 flex min-h-36 flex-col items-center justify-center gap-2 p-6 text-center">
            {current.prompt.audioText ? (
              <>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button type="button" aria-label={t("play")} onClick={() => setHasVoice(speak(current.prompt.audioText!, speechRate))} className="flex h-20 w-20 items-center justify-center rounded-2xl bg-brand text-white shadow-[0_4px_0_var(--color-brand-dark)] active:translate-y-1 active:shadow-none"><Volume2 size={36} /></button>
                  <SpeechSpeed rate={speechRate} onChange={selectSpeechRate} />
                </div>
                {!hasVoice && <p className="text-sm text-muted">{t("listenFallback")} <span className="text-lg font-semibold text-brand">{current.prompt.pinyin}</span></p>}
              </>
            ) : (
              <>
                {current.prompt.hanzi && <p className="hanzi text-6xl font-medium" lang="zh-Hans">{current.prompt.hanzi}</p>}
                {current.prompt.pinyin && <p className={current.prompt.hanzi ? "text-lg text-brand" : "text-4xl font-semibold text-brand"}>{current.prompt.pinyin}</p>}
              </>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2" role="radiogroup">
            {current.options.map((o, i) => {
              const isChoice = choice === o.id;
              const state = !feedback ? (isChoice ? "border-brand bg-brand-soft" : "border-line bg-white hover:border-brand")
                : o.id === correctId ? "border-jade bg-jade-soft" : isChoice ? "animate-shake border-brand bg-brand-soft" : "border-line bg-white opacity-60";
              return (
                <button key={o.id} type="button" role="radio" aria-checked={isChoice} disabled={Boolean(feedback)} data-option={o.id}
                  onClick={() => { sfx("tap"); setChoice(o.id); }}
                  className={`flex min-h-14 items-center gap-3 rounded-xl border-2 px-4 py-3 text-left font-semibold transition ${state}`}>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line text-xs text-muted">{i + 1}</span>
                  <span className={o.label.zh && current.type !== "hanzi_to_pinyin" ? "hanzi text-2xl" : "text-base"}>{labelText(o.label)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {feedback ? (
        <LessonFeedback correct={feedback.correct} busy={busy} onContinue={next}>
            <div className="animate-rise flex items-center gap-3" role="status">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white ${feedback.correct ? "bg-jade" : "bg-brand"}`}>{feedback.correct ? <Check size={22} strokeWidth={3} /> : <X size={22} strokeWidth={3} />}</span>
              <div>
                <p className={`font-extrabold ${feedback.correct ? "text-jade-dark" : "text-brand-dark"}`}>{feedback.correct ? (combo >= 3 ? t("combo", { n: combo }) : t("correct")) : t("wrong")}</p>
                {!feedback.correct && correctLabel && <p className="text-sm">{t("answerIs")} <span className="font-semibold">{labelText(correctLabel.label)}</span></p>}
                {!feedback.correct && current.type === "matching" && typeof feedback.correctAnswer === "object" && (
                  <ul className="text-sm" data-testid="correct-pairs">
                    {current.left.map((l) => {
                      const right = current.right.find((r) => r.id === (feedback.correctAnswer as Record<string, string>)[l.id]);
                      return <li key={l.id}><span className="hanzi font-semibold">{labelText(l.label)}</span> = {right ? labelText(right.label) : ""}</li>;
                    })}
                  </ul>
                )}
                {retrying && <p className="text-xs text-muted">{t("retryNote")}</p>}
              </div>
            </div>
        </LessonFeedback>
      ) : (
        <div className="fixed inset-x-0 bottom-0 border-t border-line bg-white px-4 py-4">
          <div className="mx-auto flex max-w-xl justify-end">
            <button type="button" disabled={!canCheck || busy} onClick={check} className="btn btn-jade px-8 py-3 text-base" data-testid="check">{t("check")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Matching({ ex, pairs, activeLeft, locked, labelText, onLeft, onRight }: {
  ex: MatchingExercise; pairs: Record<string, string>; activeLeft: string | null; locked: boolean;
  labelText: (l: Label) => string; onLeft: (id: string) => void; onRight: (id: string) => void;
}) {
  const lefts = Object.keys(pairs);
  const colorOfLeft = (id: string) => (lefts.includes(id) ? PAIR_COLORS[lefts.indexOf(id) % PAIR_COLORS.length] : null);
  const colorOfRight = (id: string) => {
    const l = lefts.find((k) => pairs[k] === id);
    return l ? colorOfLeft(l) : null;
  };
  const cell = "min-h-14 w-full rounded-xl border-2 px-3 py-3 font-semibold transition";
  return (
    <div className="animate-rise grid grid-cols-2 gap-3">
      <div className="flex flex-col gap-3">
        {ex.left.map((o) => (
          <button key={o.id} type="button" disabled={locked} data-left={o.id} aria-pressed={activeLeft === o.id} onClick={() => onLeft(o.id)}
            className={`${cell} hanzi text-2xl ${activeLeft === o.id ? "border-brand bg-brand-soft" : (colorOfLeft(o.id) ?? "border-line bg-white hover:border-brand")}`}>
            {labelText(o.label)}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        {ex.right.map((o) => (
          <button key={o.id} type="button" disabled={locked} data-right={o.id} onClick={() => onRight(o.id)}
            className={`${cell} text-sm ${colorOfRight(o.id) ?? "border-line bg-white hover:border-brand"}`}>
            {labelText(o.label)}
          </button>
        ))}
      </div>
    </div>
  );
}
