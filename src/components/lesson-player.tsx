"use client";

import { Check, Flame, Volume2, X } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { pickMeaning } from "@/i18n/locales";
import { api, ClientApiError } from "@/lib/api";
import { sfx } from "@/lib/sfx";
import { requestLesson } from "@/lib/lesson-stream";
import { glyphHighlight, playSpeech, SLOW_SPEECH_RATE, voicesReady, type PlaybackHandle, type PlaybackState } from "@/lib/speech";
import type { Answer, Exercise, Label, MatchingExercise, LessonAnswerFeedback } from "@/server/types";
import type { HomeLessonRestore } from "@/server/lessons";
import { Confetti } from "./confetti";
import { HanziStroke } from "./hanzi-stroke";
import { LessonFeedback } from "./lesson-feedback";
import { LessonExplanation } from "./lesson-explanation";
import { LearnWorldBackdrop } from "./learn-world-backdrop";
import { SpeakButton } from "./speak-button";

type LessonWord = { id: string; simplified: string; pinyin: string; meaningEn: string | null; meaningVi: string | null };
type Started = { attemptId: string; level: number; words: LessonWord[]; exercises: Exercise[] };
type Feedback = LessonAnswerFeedback;
type Result = { score: number; correct: number; total: number; passed: boolean; xpEarned: number; nextLessonId: string | null };

const PAIR_COLORS = ["bg-sky-100 border-sky-400", "bg-violet-100 border-violet-400", "bg-amber-100 border-amber-400", "bg-teal-100 border-teal-400"];

function matchesAnswer(left: Answer, right: Answer): boolean {
  if (typeof left === "string" || typeof right === "string") return left === right;
  return !!left && !!right && Object.keys(left).length === Object.keys(right).length
    && Object.entries(left).every(([id, match]) => right[id] === match);
}

type Snapshot = {
  data: Started; phase: "intro" | "quiz"; queue: number[]; introAt: number; retrying: boolean;
  answers: Record<string, Answer>; keys: [number, Feedback][]; wrongOnce: number[];
  feedback: Feedback | null; bestCombo: number | null; choice: string | null; pairs: Record<string, string>; arrange: string[];
};

function matchingSnapshot(storageKey: string, restore: HomeLessonRestore, unanswered: number[], wrong: number[]): Snapshot | null {
  try {
    const draft = JSON.parse(localStorage.getItem(storageKey) ?? "null") as Snapshot | null;
    if (!draft || draft.data?.attemptId !== restore.attemptId || !Array.isArray(draft.data.words)
      || !Array.isArray(draft.queue) || !Array.isArray(draft.keys) || !Array.isArray(draft.wrongOnce)
      || !draft.answers || Object.keys(draft.answers).length !== Object.keys(restore.answers).length
      || !Object.entries(restore.answers).every(([index, saved]) => matchesAnswer(saved.answer, draft.answers[index]!))) return null;
    const current = draft.queue[0];
    const ordinaryQueue = draft.feedback ? [current, ...unanswered] : unanswered;
    if (draft.phase === "intro") {
      if (unanswered.length !== restore.exercises.length || !draft.data.words[draft.introAt]) return null;
    } else if (draft.phase !== "quiz" || !draft.queue.length) {
      return null;
    }
    if (draft.retrying) {
      if (unanswered.length || draft.queue.some((index) => !wrong.includes(index))) return null;
    } else if (draft.queue.length !== ordinaryQueue.length || draft.queue.some((index, i) => index !== ordinaryQueue[i])
      || (draft.feedback && (current === undefined || restore.answers[current]?.correct !== draft.feedback.correct))) {
      return null;
    }
    if (new Set(draft.queue).size !== draft.queue.length || draft.wrongOnce.some((index) => !wrong.includes(index))
      || draft.keys.some(([index, feedback]) => restore.answers[index]?.correct !== feedback.correct)) return null;
    return draft;
  } catch {
    return null;
  }
}

export function LessonPlayer({ lessonId, userId, motionOff = false, restore }: { lessonId: string; userId: string; motionOff?: boolean; restore?: HomeLessonRestore }) {
  const t = useTranslations("lesson");
  const tc = useTranslations("common");
  const locale = useLocale();
  const labelText = useCallback((l: Label) => l.zh ?? pickMeaning(locale, l.en, l.vi), [locale]);

  const [data, setData] = useState<Started | null>(null);
  const [error, setError] = useState(false);
  const [phase, setPhase] = useState<"intro" | "quiz" | "result">("intro");
  const [introAt, setIntroAt] = useState(0);
  const [queue, setQueue] = useState<number[]>([]);
  const [retrying, setRetrying] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const [pairs, setPairs] = useState<Record<string, string>>({});
  const [arrange, setArrange] = useState<string[]>([]);
  const [activeLeft, setActiveLeft] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState<number | null>(0);
  const [missed, setMissed] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resultSaved, setResultSaved] = useState(false);
  const [requestError, setRequestError] = useState(false);
  const [attemptClosed, setAttemptClosed] = useState(false);
  const actionLock = useRef(false);
  const generation = useRef(0);
  const feedbackRef = useRef<Feedback | null>(null);
  const ledger = useRef<Record<string, Answer>>({});
  const submitted = useRef(false);
  const jobs = useRef(new Map<string, { run: () => Promise<void>; running: boolean }>());
  const storageKey = `chinish-lesson:${userId}:${lessonId}`;
  const [hasVoice, setHasVoice] = useState(true);
  const [introPlayback, setIntroPlayback] = useState<PlaybackState>({ status: "idle" });
  const [questionPlayback, setQuestionPlayback] = useState<PlaybackState>({ status: "idle" });
  const firstHeard = useRef(new Set<string>());
  const manuallyPlayed = useRef(new Set<string>());
  const autoplayHandle = useRef<PlaybackHandle | null>(null);
  const keys = useRef(new Map<number, Feedback>());
  const wrongOnce = useRef<number[]>([]);

  const load = useCallback(async (resume = false) => {
    const epoch = ++generation.current;
    actionLock.current = false;
    feedbackRef.current = null;
    ledger.current = {};
    submitted.current = false;
    jobs.current.clear();
    setSaving(false);
    setSaveError(false);
    setResultSaved(false);
    setRequestError(false);
    setAttemptClosed(false);
    setBusy(false);
    setError(false);
    setData(null);
    if (restore) {
      const unanswered = restore.exercises.map((exercise) => exercise.index).filter((index) => !restore.answers[index]);
      const wrong = restore.exercises.map((exercise) => exercise.index).filter((index) => restore.answers[index]?.correct === false);
      const draft = matchingSnapshot(storageKey, restore, unanswered, wrong);
      ledger.current = Object.fromEntries(Object.entries(restore.answers).map(([index, saved]) => [index, saved.answer]));
      keys.current = new Map(draft?.keys);
      wrongOnce.current = draft?.retrying ? draft.wrongOnce : unanswered.length ? wrong : draft?.feedback ? wrong : [];
      setData({ attemptId: restore.attemptId, level: restore.level, exercises: restore.exercises, words: draft?.data.words ?? [] });
      setQueue(draft?.queue ?? (unanswered.length ? unanswered : wrong));
      setPhase(draft?.phase ?? "quiz");
      setIntroAt(draft?.introAt ?? 0);
      setRetrying(draft?.retrying ?? (!unanswered.length && wrong.length > 0));
      setFeedback(draft?.feedback ?? null);
      feedbackRef.current = draft?.feedback ?? null;
      setResult(null);
      setMissed(wrong.length);
      setBestCombo(draft?.bestCombo ?? null);
      setChoice(draft?.choice ?? null);
      setPairs(draft?.pairs ?? {});
      setArrange(draft?.arrange ?? []);
      return;
    }
    if (resume) {
      try {
        const snapshot = JSON.parse(localStorage.getItem(storageKey) ?? "null");
        if (snapshot?.data?.attemptId && Array.isArray(snapshot.data.exercises) && snapshot.phase) {
          let status: { closed: boolean };
          try {
            status = await api(`/api/lessons/${lessonId}/attempts/${snapshot.data.attemptId}`);
          } catch (error) {
            if (!(error instanceof ClientApiError && error.status === 404)) {
              if (generation.current === epoch) setError(true);
              return;
            }
            status = { closed: true };
          }
          if (generation.current !== epoch) return;
          if (status.closed) {
            const stored = JSON.parse(localStorage.getItem(storageKey) ?? "null");
            if (stored?.data?.attemptId === snapshot.data.attemptId) localStorage.removeItem(storageKey);
          } else {
            ledger.current = snapshot.answers ?? {};
            keys.current = new Map(snapshot.keys ?? []);
            wrongOnce.current = snapshot.wrongOnce ?? [];
            setData(snapshot.data);
            setQueue(snapshot.queue);
            setPhase(snapshot.phase);
            setIntroAt(snapshot.introAt ?? 0);
            setRetrying(Boolean(snapshot.retrying));
            setFeedback(snapshot.feedback ?? null);
            feedbackRef.current = snapshot.feedback ?? null;
            setResult(snapshot.result ?? null);
            setMissed(snapshot.missed ?? 0);
            setBestCombo(snapshot.bestCombo ?? 0);
            setChoice(snapshot.choice ?? null);
            setPairs(snapshot.pairs ?? {});
            setArrange(snapshot.arrange ?? []);
            setSaveError(snapshot.phase === "result");
            return;
          }
        }
      } catch { /* An unavailable or outdated snapshot must not block a new attempt. */ }
    }
    api<Started>(`/api/lessons/${lessonId}/start`, { method: "POST" })
      .then((d) => {
        if (generation.current !== epoch) return;
        keys.current = new Map();
        firstHeard.current = new Set();
        manuallyPlayed.current = new Set();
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
        setArrange([]);
      })
      .catch(() => { if (generation.current === epoch) setError(true); });
  }, [lessonId, restore, storageKey]);

  const invalidateLoad = useCallback(() => { generation.current++; }, []);
  useEffect(() => {
    void load(true);
    return invalidateLoad;
  }, [invalidateLoad, load]);
  useEffect(() => {
    if (!data) return;
    try {
      if (resultSaved) { localStorage.removeItem(storageKey); return; }
      localStorage.setItem(storageKey, JSON.stringify({ data, phase, queue, introAt, retrying, feedback,
        result, missed, bestCombo, choice, pairs, arrange, answers: ledger.current, keys: [...keys.current], wrongOnce: wrongOnce.current }));
    } catch { /* In-memory retries still work when storage is disabled. */ }
  }, [data, phase, queue, introAt, retrying, feedback, result, missed, bestCombo, choice, pairs, arrange, resultSaved, storageKey]);
  useEffect(() => void voicesReady().then(setHasVoice), []);

  const current = data && queue.length ? data.exercises[queue[0]!] : null;
  const introWord = data?.words[introAt];

  useEffect(() => {
    if (phase !== "intro" || !introWord) return;
    const key = `intro:${introWord.id}`;
    let cancelled = false;
    void voicesReady().then((ready) => {
      if (cancelled || firstHeard.current.has(key) || manuallyPlayed.current.has(key)) return;
      firstHeard.current.add(key);
      if (!ready) { setHasVoice(false); return; }
      const handle = playSpeech(introWord.simplified, SLOW_SPEECH_RATE, setIntroPlayback);
      autoplayHandle.current = handle;
      setHasVoice(Boolean(handle));
    });
    return () => {
      cancelled = true;
      const handle = autoplayHandle.current;
      autoplayHandle.current = null;
      handle?.stop();
    };
  }, [phase, introWord]);
  useEffect(() => {
    if (phase !== "quiz" || current?.type !== "listening" || !current.prompt.audioText) return;
    const key = `question:${current.index}`;
    let cancelled = false;
    void voicesReady().then((ready) => {
      if (cancelled || firstHeard.current.has(key) || manuallyPlayed.current.has(key)) return;
      firstHeard.current.add(key);
      if (!ready) { setHasVoice(false); return; }
      const handle = playSpeech(current.prompt.audioText!, SLOW_SPEECH_RATE, setQuestionPlayback);
      autoplayHandle.current = handle;
      setHasVoice(Boolean(handle));
    });
    return () => {
      cancelled = true;
      const handle = autoplayHandle.current;
      autoplayHandle.current = null;
      handle?.stop();
    };
  }, [phase, current]);

  function updateSaveState() {
    if (submitted.current) return;
    setSaving([...jobs.current.values()].some((job) => job.running));
    setSaveError([...jobs.current.values()].some((job) => !job.running));
  }

  function runJob(id: string, run: () => Promise<void>) {
    if (jobs.current.get(id)?.running || submitted.current) return;
    const epoch = generation.current;
    const job = { run, running: true };
    jobs.current.set(id, job);
    updateSaveState();
    void run().then(() => {
      if (generation.current === epoch && jobs.current.get(id) === job) jobs.current.delete(id);
    }).catch((error) => {
      job.running = false;
      if (generation.current === epoch && error instanceof ClientApiError && error.code === "attempt_closed") {
        setAttemptClosed(true);
        setFeedback(null);
        feedbackRef.current = null;
        setRequestError(true);
        actionLock.current = false;
        setBusy(false);
      }
    }).finally(() => { if (generation.current === epoch) updateSaveState(); });
  }

  function finish(attemptId: string) {
    if (jobs.current.get("submit")?.running || submitted.current) return;
    const epoch = generation.current;
    setPhase("result");
    runJob("submit", () => requestLesson<Result>(`/api/lessons/${lessonId}/submit`, { attemptId, answers: ledger.current },
      (grade) => {
        if (generation.current !== epoch) return;
        setResult(grade);
        if (grade.passed) sfx("win");
      }, (saved) => {
        if (generation.current !== epoch) return;
        setResult(saved);
        submitted.current = true;
        setResultSaved(true);
        setSaving(false);
        setSaveError(false);
        jobs.current.clear();
        try { localStorage.removeItem(storageKey); } catch { /* Storage may be unavailable. */ }
      }));
  }

  function showFeedback(fb: Feedback) {
    feedbackRef.current = fb;
    setFeedback(fb);
    setRequestError(false);
    actionLock.current = false;
    setBusy(false);
    sfx(fb.correct ? "correct" : "wrong");
    if (fb.correct) {
      const c = combo + 1;
      setCombo(c);
      setBestCombo((b) => b === null ? null : Math.max(b, c));
    } else {
      setCombo(0);
      wrongOnce.current.push(current!.index);
    }
  }

  function check() {
    if (!data || !current || actionLock.current || feedbackRef.current) return;
    if (current.type === "matching" ? Object.keys(pairs).length !== current.left.length
      : current.type === "arrange_chars" ? arrange.length !== current.tokens.length : choice == null) return;
    actionLock.current = true;
    setBusy(true);
    const answer: Answer = current.type === "matching" ? { ...pairs }
      : current.type === "arrange_chars" ? arrange.map((id) => current.tokens.find((token) => token.id === id)?.text ?? "").join("") : choice!;
    const known = keys.current.get(current.index);
    if (known) {
      // Retry round: graded locally; the server keeps the first answer for the score.
      showFeedback({ ...known, correct: matchesAnswer(known.correctAnswer, answer) });
      return;
    }
    const index = current.index;
    const epoch = generation.current;
    const persistedRetry = retrying && Object.hasOwn(ledger.current, index);
    ledger.current[index] ??= answer;
    runJob(`answer:${index}`, async () => {
      let received = keys.current.has(index);
      const receive = (fb: Feedback) => {
        if (generation.current !== epoch || received) return;
        received = true;
        keys.current.set(index, fb);
        if (!persistedRetry && !fb.correct) setMissed((m) => m + 1);
        showFeedback(persistedRetry ? { ...fb, correct: matchesAnswer(fb.correctAnswer, answer) } : fb);
      };
      try {
        await requestLesson<Feedback>(`/api/lessons/${lessonId}/answer`, { attemptId: data.attemptId, exerciseIndex: index, answer: ledger.current[index] },
          (fb) => { if (!restore) receive(fb); },
          (saved) => {
            // Another browser can win the first answer. Use the confirmed grade on a restored attempt.
            if (restore) receive(saved);
            if (generation.current === epoch) keys.current.set(index, saved);
          });
      } catch (error) {
        if (generation.current === epoch && !received) {
          setRequestError(true);
          actionLock.current = false;
          setBusy(false);
        }
        throw error;
      }
    });
  }

  function retrySave() {
    if (phase === "result" && data) { finish(data.attemptId); return; }
    for (const [id, job] of jobs.current) if (!job.running) runJob(id, job.run);
  }

  function next() {
    if (!data || !feedbackRef.current || actionLock.current) return;
    // Consume feedback synchronously, so a second click/Enter cannot advance twice.
    actionLock.current = true;
    feedbackRef.current = null;
    const rest = queue.slice(1);
    setFeedback(null);
    setChoice(null);
    setPairs({});
    setArrange([]);
    setActiveLeft(null);
    if (rest.length) setQueue(rest);
    else if (wrongOnce.current.length) {
      // Missed questions come back until answered correctly (errorful learning + immediate correction).
      setQueue([...new Set(wrongOnce.current)]);
      wrongOnce.current = [];
      setRetrying(true);
    } else {
      setQueue([]);
      finish(data.attemptId);
    }
    actionLock.current = false;
  }

  if (attemptClosed && restore) return (
    <div className="flex flex-col items-center gap-4 py-24 text-center" role="alert" data-testid="lesson-resume-stale">
      <p className="font-bold">{t("homeResumeStale")}</p>
      <Link href="/learn" className="btn btn-ghost">{t("backToPath")}</Link>
    </div>
  );

  const saveStatus = attemptClosed ? <div className="mb-4 rounded-xl border border-line bg-white p-3 text-sm" role="alert">
    <p>{t("attemptClosed")}</p>
    <button type="button" className="btn btn-primary mt-2" onClick={() => {
      try {
        const snapshot = JSON.parse(localStorage.getItem(storageKey) ?? "null");
        if (snapshot?.data?.attemptId === data?.attemptId) localStorage.removeItem(storageKey);
      } catch { /* A stale draft must not block recovery when storage is unavailable. */ }
      void load();
    }}>{t("startNewAttempt")}</button>
  </div> : (saveError || requestError || (phase === "result" && saving)) && !resultSaved ? <div className="mb-4 rounded-xl border border-line bg-white p-3 text-sm" role="status">
    <p>{saveError || requestError ? t("saveFailed") : t("saving")}</p>
    {(saveError || requestError) && <button type="button" onClick={retrySave} disabled={saving} className="btn btn-ghost mt-2">{tc("retry")}</button>}
  </div> : null;

  if (error) {
    return (
      <div className="flex flex-col items-center gap-4 py-24 text-center" role="alert">
        <p className="font-bold">{t("loadError")}</p>
        <div className="flex gap-3">
          <button type="button" className="btn btn-primary" onClick={() => load(true)}>{tc("retry")}</button>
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

  const worldBackdrop = <LearnWorldBackdrop level={data.level} animated={!motionOff} />;

  if (phase === "result" && !result) return <div className="lesson-game mx-auto max-w-md py-12 text-center" data-testid="lesson-finishing">{worldBackdrop}{saveStatus}<p>{t("finishing")}</p></div>;

  if (phase === "result" && result) {
    const pct = Math.round(result.score * 100);
    const starCount = result.score >= 1 ? 3 : result.score >= 0.9 ? 2 : result.score >= 0.8 ? 1 : 0;
    return (
      <div className="lesson-game mx-auto flex max-w-md flex-col items-center gap-5 py-8 text-center" data-testid="lesson-result" data-passed={result.passed}>
        {worldBackdrop}
        {saveStatus}
        {result.passed && <Confetti />}
        <div className={`animate-pop flex h-28 w-28 items-center justify-center rounded-full text-4xl font-extrabold text-white ${result.passed ? "bg-jade" : "bg-slate-400"}`}>{pct}%</div>
        <p className="text-3xl" aria-label={`${starCount}/3`} role="img">{"★".repeat(starCount).padEnd(3, "☆")}</p>
        <h1 className="text-2xl font-extrabold">{result.passed ? t("passed") : t("failed")}</h1>
        {!result.passed && <p className="text-muted">{t("failedDesc")}</p>}
        <div className={`grid w-full gap-3 ${bestCombo === null ? "grid-cols-2" : "grid-cols-3"}`}>
          {[
            [t("score"), `${result.correct}/${result.total}`],
            [t("xp"), `+${result.xpEarned}`],
            ...(bestCombo === null ? [] : [[t("bestCombo"), String(bestCombo)]]),
          ].map(([label, value]) => (
            <div key={label} className="card animate-rise p-3">
              <p className="text-xl font-extrabold">{value}</p>
              <p className="text-xs text-muted">{label}</p>
            </div>
          ))}
        </div>
        {missed > 0 && <p className="text-sm text-muted">{t("addedToReview", { n: missed })}</p>}
        {result.xpEarned === 0 && result.correct > 0 && <p className="text-sm text-muted">{t("xpMasteryNote")}</p>}
        <div className="flex w-full flex-col gap-3">
          {resultSaved && result.passed && result.nextLessonId && <a href={`/learn/lesson/${result.nextLessonId}`} className="btn btn-jade py-3 text-base">{t("nextLesson")}</a>}
          {restore ? resultSaved && <a href={`/learn/lesson/${lessonId}`} className="btn btn-ghost py-3 text-base">{t("retry")}</a>
            : <button type="button" className={`btn py-3 text-base ${result.passed ? "btn-ghost" : "btn-primary"}`} onClick={() => load()} disabled={!resultSaved}>{t("retry")}</button>}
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
      <Link href="/learn" aria-label={t("quit")} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center text-muted hover:text-ink"><X size={24} /></Link>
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
      <div className="lesson-game mx-auto max-w-xl" data-testid="lesson-intro">
        {worldBackdrop}
        {top}
        {saveStatus}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-extrabold">{t("introTitle")} <span className="text-sm font-semibold text-muted">{introAt + 1}/{data.words.length}</span></h1>
          <button type="button" className="min-h-11 text-sm font-semibold text-brand" onClick={() => setPhase("quiz")}>{t("skip")}</button>
        </div>
        <div key={introWord.id} className="card animate-rise flex flex-col items-center gap-3 p-6 text-center">
          <p className="hanzi wrap-anywhere text-6xl font-medium" lang="zh-Hans">
            {glyphHighlight(introWord.simplified, introPlayback).map((glyph, i) => <span key={i} className="speech-glyph" data-active={glyph.active ? "true" : undefined}>{glyph.text}</span>)}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 text-xl font-semibold text-brand">
            <span className="wrap-anywhere min-w-0">{introWord.pinyin}</span>
            <SpeakButton text={introWord.simplified} label={t("play")} allowSlow onPlaybackState={setIntroPlayback}
              onPlaybackResult={(ok) => { manuallyPlayed.current.add(`intro:${introWord.id}`); setHasVoice(ok); }} />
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
    if (phase === "quiz" && data.exercises.every((exercise) => Object.hasOwn(ledger.current, exercise.index))) return (
      <div className="py-12 text-center">
        <button type="button" className="btn btn-primary" data-testid="lesson-resume-submit" onClick={() => finish(data.attemptId)}>
          {t("homeResumeSubmit")}
        </button>
      </div>
    );
    return <div className="py-24 text-center text-muted" role="status">{tc("loading")}</div>;
  }

  const canCheck = current.type === "matching" ? Object.keys(pairs).length === current.left.length
    : current.type === "arrange_chars" ? arrange.length === current.tokens.length : choice != null;
  const correctId = feedback && typeof feedback.correctAnswer === "string" ? feedback.correctAnswer : null;
  const correctLabel = correctId && current.type !== "matching" && current.type !== "arrange_chars" ? current.options.find((o) => o.id === correctId) : null;

  return (
    <div className="lesson-game lesson-check-reserved mx-auto max-w-xl" data-testid="lesson-quiz" data-type={current.type} data-index={current.index}>
      {worldBackdrop}
      {top}
      {saveStatus}
      <div className="mb-1 flex items-center gap-2">
        {retrying && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">{t("retryRound")}</span>}
        {current.type !== "matching" && current.review && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-bold text-sky-800">{t("reviewTag")}</span>}
      </div>
      <h1 className="mb-5 text-xl font-extrabold">{t(`q_${current.type}`)}</h1>

      {current.type === "arrange_chars" ? (
        <ArrangeChars ex={current} arrange={arrange} locked={Boolean(feedback) || busy || requestError} labelText={labelText}
          onAdd={(id) => { sfx("tap"); setArrange((items) => items.includes(id) ? items : [...items, id]); }}
          onRemove={(index) => { sfx("tap"); setArrange((items) => items.filter((_, i) => i !== index)); }}
        />
      ) : current.type === "matching" ? (
        <Matching ex={current} pairs={pairs} activeLeft={activeLeft} locked={Boolean(feedback) || busy || requestError} labelText={labelText}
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
                <div className="flex flex-wrap items-center justify-center gap-3" data-playing={questionPlayback.status === "playing" ? "true" : undefined}>
                  <SpeakButton text={current.prompt.audioText!} size={36} large label={t("play")} allowSlow onPlaybackState={setQuestionPlayback}
                    onPlaybackResult={(ok) => { manuallyPlayed.current.add(`question:${current.index}`); setHasVoice(ok); }} />
                </div>
                {!hasVoice && <p className="wrap-anywhere text-sm text-muted">{t("listenFallback")} <span className="text-lg font-semibold text-brand">{current.prompt.pinyin}</span></p>}
              </>
            ) : (
              <>
                {current.prompt.hanzi && <p className={`hanzi wrap-anywhere font-medium ${current.type === "translate_vi" ? "text-3xl" : "text-6xl"}`} lang="zh-Hans">{current.prompt.hanzi}</p>}
                {current.prompt.translation && <p className="wrap-anywhere text-2xl font-semibold">{labelText(current.prompt.translation)}</p>}
                {current.prompt.pinyin && <p className={`wrap-anywhere ${current.prompt.hanzi ? "text-lg text-brand" : "text-4xl font-semibold text-brand"}`}>{current.prompt.pinyin}</p>}
              </>
            )}
          </div>
          <div className={`grid gap-3 ${current.type === "translate_vi" || current.type === "translate_zh" ? "" : "sm:grid-cols-2"}`} role="radiogroup">
            {current.options.map((o, i) => {
              const isChoice = choice === o.id;
              const state = !feedback ? (isChoice ? "border-brand bg-brand-soft" : "border-line bg-white hover:border-brand")
                : o.id === correctId ? "border-jade bg-jade-soft" : isChoice ? "animate-shake border-brand bg-brand-soft" : "border-line bg-white opacity-60";
              return (
                <button key={o.id} type="button" role="radio" aria-checked={isChoice} disabled={Boolean(feedback) || busy || requestError} data-option={o.id}
                  onClick={() => { sfx("tap"); setChoice(o.id); }}
                  className={`flex min-h-14 items-center gap-3 rounded-xl border-2 px-4 py-3 text-left font-semibold transition ${state}`}>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line text-xs text-muted">{i + 1}</span>
                  <span className={`wrap-anywhere min-w-0 ${o.label.zh && current.type !== "hanzi_to_pinyin" ? "hanzi text-2xl" : "text-base"}`}>{labelText(o.label)}</span>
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
                {retrying && <p className="text-xs text-muted">{t("retryNote")}</p>}
              </div>
            </div>
          <LessonExplanation exercise={current} feedback={feedback} answer={current.type === "matching" ? pairs
            : current.type === "arrange_chars" ? arrange.map((id) => current.tokens.find((token) => token.id === id)?.text ?? "").join("") : (choice ?? "")} />
        </LessonFeedback>
      ) : (
        <div className="lesson-check-bar fixed inset-x-0 bottom-0 border-t border-line bg-white px-4 py-4">
          <div className="mx-auto flex max-w-xl justify-end">
            <button type="button" disabled={!canCheck || busy || requestError} onClick={check} className="btn btn-jade min-h-11 px-8 py-3 text-base" data-testid="check">{t("check")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function ArrangeChars({ ex, arrange, locked, labelText, onAdd, onRemove }: {
  ex: Extract<Exercise, { type: "arrange_chars" }>; arrange: string[]; locked: boolean;
  labelText: (l: Label) => string; onAdd: (id: string) => void; onRemove: (index: number) => void;
}) {
  const t = useTranslations("lesson");
  const selected = arrange.map((id) => ex.tokens.find((token) => token.id === id)).filter(Boolean);
  const selectedIds = new Set(arrange);
  const unused = ex.tokens.filter((token) => !selectedIds.has(token.id));
  return (
    <div key={ex.index} className="animate-rise">
      <div className="card mb-5 flex min-h-36 flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="wrap-anywhere text-3xl font-semibold">{labelText(ex.prompt.meaning)}</p>
        <p className="wrap-anywhere text-lg text-brand">{ex.prompt.pinyin}</p>
      </div>
      <div className="mb-4">
        <p className="mb-2 text-sm font-semibold text-muted">{t("arrangeAnswer")}</p>
        <div className="flex min-h-16 flex-wrap items-center gap-2 rounded-xl border-2 border-dashed border-line bg-white/70 p-3" data-testid="arrange-answer">
          {!selected.length && <span className="text-sm text-muted">{t("arrangeEmpty")}</span>}
          {selected.map((token, index) => (
            <button key={`${token!.id}-${index}`} type="button" disabled={locked} onClick={() => onRemove(index)}
              className="hanzi min-h-12 min-w-12 rounded-xl border-2 border-brand bg-brand-soft px-3 text-2xl font-semibold transition hover:bg-brand-soft/70">
              {token!.text}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm font-semibold text-muted">{t("arrangeBank")}</p>
        <div className="flex flex-wrap gap-2" data-testid="arrange-bank">
          {unused.map((token) => (
            <button key={token.id} type="button" disabled={locked} onClick={() => onAdd(token.id)}
              className="hanzi min-h-12 min-w-12 rounded-xl border-2 border-line bg-white px-3 text-2xl font-semibold transition hover:border-brand">
              {token.text}
            </button>
          ))}
        </div>
      </div>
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
