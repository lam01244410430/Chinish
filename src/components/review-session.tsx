"use client";

import { PartyPopper } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { glyphHighlight, type PlaybackState } from "@/lib/speech";
import { sfx } from "@/lib/sfx";
import { HskBadge } from "./hsk-badge";
import flipStyles from "./review-flip.module.css";
import { SpeakButton } from "./speak-button";

type Card = { id: string; word: { id: string; simplified: string; traditional: string; pinyin: string; meaningEn: string[]; meaningVi: string[]; hskLevel: number | null } };
type Queue = { dueCount: number; totalCards: number; cards: Card[] };

const RATINGS = [
  { rating: 1, key: "again", cls: "bg-brand text-white shadow-[0_3px_0_var(--color-brand-dark)]" },
  { rating: 2, key: "hard", cls: "bg-amber-500 text-white shadow-[0_3px_0_#b45309]" },
  { rating: 3, key: "good", cls: "bg-jade text-white shadow-[0_3px_0_var(--color-jade-dark)]" },
  { rating: 4, key: "easy", cls: "bg-sky-500 text-white shadow-[0_3px_0_#0369a1]" },
] as const;

export function ReviewSession() {
  const t = useTranslations("review");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [queue, setQueue] = useState<Queue | null>(null);
  const [error, setError] = useState(false);
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [playbackState, setPlaybackState] = useState<PlaybackState>({ status: "idle" });

  const load = useCallback(() => {
    setError(false);
    setQueue(null);
    api<Queue>("/api/review/queue")
      .then((q) => {
        setQueue(q);
        setAt(0);
        setShown(false);
      })
      .catch(() => setError(true));
  }, []);
  useEffect(load, [load]);

  const card = queue?.cards[at];

  const rate = useCallback(
    async (rating: number) => {
      if (!card || busy) return;
      setBusy(true);
      try {
        await api(`/api/review/${card.id}/rate`, { body: { rating } });
        sfx(rating === 1 ? "wrong" : "correct");
        setDoneCount((n) => n + 1);
        setShown(false);
        setAt((i) => i + 1);
        router.refresh();
      } catch {
        setError(true);
      } finally {
        setBusy(false);
      }
    },
    [card, busy, router],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!card) return;
      if (!shown && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        setShown(true);
      } else if (shown && ["1", "2", "3", "4"].includes(e.key)) void rate(Number(e.key));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [card, shown, rate]);

  if (error) {
    return (
      <div className="flex flex-col items-center gap-4 py-24 text-center" role="alert">
        <p className="font-bold">{tc("error")}</p>
        <button type="button" className="btn btn-primary" onClick={load}>{tc("retry")}</button>
      </div>
    );
  }
  if (!queue) {
    return (
      <div className="flex flex-col items-center gap-3 py-24 text-muted" role="status">
        <span className="h-8 w-8 animate-spin rounded-full border-4 border-line border-t-brand" aria-hidden />
        {tc("loading")}
      </div>
    );
  }

  if (!card) {
    const finished = doneCount > 0;
    const more = queue.dueCount - queue.cards.length;
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center" data-testid={finished ? "review-done" : "review-empty"}>
        <PartyPopper size={48} className={finished ? "text-gold" : "text-line"} aria-hidden />
        <h1 className="text-2xl font-extrabold">{finished ? t("done") : t("empty")}</h1>
        <p className="text-muted">{finished ? t("doneDesc", { n: doneCount }) : t("emptyDesc")}</p>
        <div className="flex flex-wrap justify-center gap-3">
          {finished && more > 0 && <button type="button" className="btn btn-jade" onClick={load}>{t("more")}</button>}
          <Link href="/learn" className="btn btn-primary">{t("goLearn")}</Link>
          <Link href="/dictionary" className="btn btn-ghost">{t("goDict")}</Link>
        </div>
      </div>
    );
  }

  const w = card.word;
  // Meanings follow the dictionary language: Vietnamese UI → Vietnamese,
  // English and Chinese UI → English (the Chinese UI is a Chinese–English
  // dictionary; the DB stores no Chinese glosses). Lam 2026-12-11 18:30.
  const primary = locale === "vi" ? (w.meaningVi.length ? w.meaningVi : w.meaningEn) : w.meaningEn.length ? w.meaningEn : w.meaningVi;
  const left = queue.dueCount - at;
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">{t("title")}</h1>
        <span className="text-sm font-semibold text-muted" data-testid="review-left">{t("due", { n: left })}</span>
      </div>
      <div key={card.id} className="card animate-rise min-h-72 p-8 text-center" data-testid="review-card">
        <div className={flipStyles.scene}>
          <div className={flipStyles.inner} data-flipped={shown ? "true" : undefined}>
            <div className={flipStyles.face} aria-hidden={shown || undefined} inert={shown ? true : undefined}>
              <div className="flex min-h-56 flex-col items-center justify-center gap-4">
                <HskBadge level={w.hskLevel} />
                <p className="hanzi text-7xl font-medium" lang="zh-Hans">
                  {glyphHighlight(w.simplified, playbackState).map((glyph, i) => <span key={i} className="speech-glyph" data-active={glyph.active ? "true" : undefined}>{glyph.text}</span>)}
                </p>
              </div>
            </div>
            <div className={`${flipStyles.face} ${flipStyles.back}`} aria-hidden={!shown || undefined} inert={!shown ? true : undefined}>
              <div className="flex min-h-56 flex-col items-center justify-center gap-2" data-testid="review-answer">
                <p className="flex flex-wrap items-center justify-center gap-2 text-2xl font-semibold text-brand">
                  <span className="wrap-anywhere min-w-0">{w.pinyin}</span>
                  <SpeakButton text={w.simplified} onPlaybackState={setPlaybackState} />
                </p>
                <ul className="space-y-1">{primary.slice(0, 4).map((m, i) => <li key={i}>{m}</li>)}</ul>
                <Link href={`/dictionary/${w.id}`} className="text-sm font-semibold text-brand">{tc("more")}</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
      {shown ? (
        <div className="grid grid-cols-4 gap-2">
          {RATINGS.map(({ rating, key, cls }) => (
            <button key={key} type="button" disabled={busy} onClick={() => rate(rating)} data-rating={rating}
              className={`btn flex-col gap-0 px-1 py-3 active:translate-y-[2px] active:shadow-none ${cls}`}>
              {t(key)}
              <span className="text-[10px] font-normal opacity-80">{rating}</span>
            </button>
          ))}
        </div>
      ) : (
        <button type="button" className="btn btn-primary min-h-11 py-3.5 text-base" onClick={() => setShown(true)} data-testid="review-show">{t("show")}</button>
      )}
    </div>
  );
}
