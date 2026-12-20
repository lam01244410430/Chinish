"use client";

import { ArrowRight, BookOpen, Check, CircleAlert, Layers, RotateCw } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Kbd } from "@/components/ui/kbd";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { glyphHighlight, type PlaybackState } from "@/lib/speech";
import { sfx } from "@/lib/sfx";
import { wordHref } from "@/lib/word-url";
import flipStyles from "./review-flip.module.css";
import { SpeakButton } from "./speak-button";

type Card = { id: string; word: { id: string; simplified: string; traditional: string; pinyin: string; pinyinNumbered: string; meaningEn: string[]; meaningVi: string[]; hskLevel: number | null } };
type Queue = { dueCount: number; totalCards: number; cards: Card[] };

const RATINGS = [
  { rating: 1, key: "again", variant: "outline", tone: "text-ds-destructive hover:bg-ds-destructive-soft" },
  { rating: 2, key: "hard", variant: "outline", tone: "text-ds-warning hover:bg-ds-warning-soft" },
  { rating: 3, key: "good", variant: "primary", tone: "border-ds-success bg-ds-success hover:bg-ds-success/90 active:bg-ds-success/80" },
  { rating: 4, key: "easy", variant: "outline", tone: "text-ds-info hover:bg-ds-info-soft" },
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

  return (
    <div className="mx-auto grid max-w-2xl gap-5 sm:gap-6">
      <header className="grid justify-items-start gap-2">
        <Badge><Layers className="size-3.5" aria-hidden />{t("label")}</Badge>
        <h1 className="text-ds-display font-extrabold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-ds-muted">{t("intro")}</p>
      </header>
      {error ? (
        <EmptyState role="alert" title={tc("error")} icon={<CircleAlert />} action={<Button onClick={load}>{tc("retry")}</Button>} />
      ) : !queue ? (
        <div className="grid gap-4" role="status" aria-label={tc("loading")}>
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : !card ? (
        <EmptyState
          data-testid={doneCount > 0 ? "review-done" : "review-empty"}
          title={t(doneCount > 0 ? "done" : "emptyTitle")}
          description={doneCount > 0 ? t("doneDesc", { n: doneCount }) : t("emptyDescription")}
          icon={doneCount > 0 ? <Check /> : <BookOpen />}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {doneCount > 0 && queue.dueCount > queue.cards.length && <Button onClick={load}>{t("more")}</Button>}
              <Button asChild variant={doneCount > 0 && queue.dueCount > queue.cards.length ? "outline" : "primary"}><Link href="/learn">{t("goLearn")}</Link></Button>
              <Button asChild variant="ghost"><Link href="/dictionary">{t("goDict")}</Link></Button>
            </div>
          }
        />
      ) : (
        <>
          <Card className="grid gap-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold">{t("progress")}</span>
              <Badge variant="muted" data-testid="review-left">{t("due", { n: queue.dueCount - at })}</Badge>
            </div>
            <Progress value={at} max={queue.cards.length} aria-label={t("progress")} />
            <p className="text-ds-caption text-ds-muted" aria-live="polite">{t("sessionStats", { current: at + 1, total: queue.cards.length, reviewed: doneCount })}</p>
          </Card>
          <Flashcard key={card.id} word={card.word} shown={shown} locale={locale} playbackState={playbackState} onPlaybackState={setPlaybackState} />
          {shown ? (
            <div className="grid gap-2" role="group" aria-label={t("ratePrompt")}>
              <p className="text-center text-sm font-semibold text-ds-muted">{t("ratePrompt")}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {RATINGS.map(({ rating, key, variant, tone }) => (
                  <Button key={key} variant={variant} disabled={busy} onClick={() => rate(rating)} data-rating={rating}
                    aria-keyshortcuts={String(rating)} className={cn("min-w-0 justify-between px-3 sm:flex-col sm:gap-1 sm:py-2", tone)}>
                    {t(key)} <Kbd aria-hidden>{rating}</Kbd>
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid gap-2">
              <Button size="lg" onClick={() => setShown(true)} aria-keyshortcuts="Space Enter" data-testid="review-show">
                <RotateCw className="size-4" aria-hidden />{t("show")}
              </Button>
              <p className="text-center text-ds-caption text-ds-muted">{t("showHint")}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Flashcard({ word, shown, locale, playbackState, onPlaybackState }: {
  word: Card["word"]; shown: boolean; locale: string; playbackState: PlaybackState; onPlaybackState: (state: PlaybackState) => void;
}) {
  const t = useTranslations("review");
  const tc = useTranslations("common");
  const primary = locale === "vi" ? (word.meaningVi.length ? word.meaningVi : word.meaningEn) : word.meaningEn.length ? word.meaningEn : word.meaningVi;
  return (
    <Card className="relative overflow-hidden border-brand/20 bg-ds-paper text-center" data-testid="review-card">
      <div className="absolute inset-x-0 top-0 h-1 bg-brand" aria-hidden />
      <div className={flipStyles.scene}>
        <div className={flipStyles.inner} data-flipped={shown ? "true" : undefined}>
          <div className={flipStyles.face} aria-hidden={shown || undefined} inert={shown ? true : undefined}>
            <div className="grid min-h-64 content-center justify-items-center gap-4 p-5 sm:min-h-72">
              {word.hskLevel != null && <Badge variant="outline">{t("hskLevel", { level: word.hskLevel >= 7 ? t("advancedLevel") : word.hskLevel })}</Badge>}
              <p className="wrap-anywhere font-hanzi text-5xl leading-tight font-medium sm:text-7xl" lang="zh-Hans">{word.simplified}</p>
              <p className="text-ds-caption font-semibold tracking-wider text-ds-muted uppercase">{t("frontLabel")}</p>
            </div>
          </div>
          <div className={cn(flipStyles.face, flipStyles.back)} aria-hidden={!shown || undefined} inert={!shown ? true : undefined}>
            <div className="grid min-h-64 content-center justify-items-center gap-1 p-5 sm:min-h-72" data-testid="review-answer">
              <p className="wrap-anywhere font-hanzi text-3xl font-semibold" lang="zh-Hans">
                {glyphHighlight(word.simplified, playbackState).map((glyph, i) => <span key={i} className="speech-glyph" data-active={glyph.active ? "true" : undefined}>{glyph.text}</span>)}
              </p>
              <div className="flex min-w-0 flex-wrap items-center justify-center gap-2 text-ds-title font-semibold text-brand-dark">
                <span className="wrap-anywhere min-w-0">{word.pinyin}</span>
                <SpeakButton text={word.simplified} onPlaybackState={onPlaybackState} variant="design-system" />
              </div>
              <ul className="wrap-anywhere min-w-0 space-y-1 text-sm">{primary.slice(0, 4).map((m, i) => <li key={i}>{m}</li>)}</ul>
              <Button asChild variant="link">
                <Link href={wordHref(word.simplified, word.pinyinNumbered, word.traditional)}>{tc("more")} <ArrowRight className="size-4" aria-hidden /></Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
