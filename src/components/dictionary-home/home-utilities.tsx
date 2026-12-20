"use client";

import Link from "next/link";
import { wordHref } from "@/lib/word-url";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useDictionaryHistory } from "@/lib/dictionary-history";
import styles from "@/app/dictionary-home.module.css";
import type { HomeContinueLearning } from "@/server/path";
import { ChinishIcon } from "../chinish-icons";
import { SaveButton } from "../save-button";
import { SpeakButton } from "../speak-button";
import { BookOpen, ClipboardList, GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";

// Recents and detailed history share the local store. Save state comes
// from a bounded batch status call, with pending and retry states per row.
export function HomeUtilities({ signedIn, locale, resume }: { signedIn: boolean; locale: string; resume?: HomeContinueLearning }) {
  const t = useTranslations("dictionaryHome");
  const nav = useTranslations("nav");
  const { items } = useDictionaryHistory();
  const history = useMemo(() => items.slice(0, 4), [items]);
  const idsKey = history.map((item) => item.wordId).join(",");
  const [savedIds, setSavedIds] = useState<Set<string> | null>(null);
  const [saveError, setSaveError] = useState(false);

  useEffect(() => {
    if (!signedIn || history.length === 0) return;
    let cancelled = false;
    setSavedIds(null);
    setSaveError(false);
    api<{ savedWordIds: string[] }>(`/api/review/cards/status?ids=${encodeURIComponent(idsKey)}`)
      .then((data) => {
        if (!cancelled) setSavedIds(new Set(data.savedWordIds));
      })
      .catch(() => {
        if (!cancelled) setSaveError(true);
      });
    return () => {
      cancelled = true;
    };
    // idsKey is the stable join of the history word ids.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, idsKey]);

  const timeFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : locale, {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    [locale],
  );

  const lesson = resume && "lesson" in resume ? resume.lesson : null;
  const lessonPath = lesson ? `/learn/lesson/${lesson.id}` : "/learn";
  const learnHref = resume?.state === "guest" ? "/login?next=%2F%23home-utilities-title"
    : resume?.state === "resume" ? `${lessonPath}?attempt=${encodeURIComponent(resume.attemptId)}` : lessonPath;
  const learnDescription = lesson ? t("continueLearningLesson", {
    level: lesson.level === 7 ? "7-9" : lesson.level, unit: lesson.unit, lesson: lesson.index,
  }) : t(resume?.state === "guest" ? "continueLearningGuest"
    : resume?.state === "complete" ? "continueLearningComplete"
    : resume?.state === "unavailable" ? "continueLearningUnavailable"
    : "learnDescription");
  const learnAction = resume?.state === "resume" ? t("continueLearningResume")
    : resume?.state === "next" ? t("continueLearningNext")
    : resume?.state === "retry" ? t("continueLearningRetry")
    : resume?.state === "complete" || resume?.state === "unavailable" ? t("continueLearningPath")
    : resume?.state === "guest" ? nav("login") : null;

  return (
    <>
      <Card className={styles.banner} role="region" aria-labelledby="home-banner-title" data-testid="home-banner">
        <div className={styles.bannerCopy}>
          <h2 id="home-banner-title" className={styles.bannerTitle}>{t("bannerTitle")}</h2>
          <p className={styles.bannerBody}>{t("bannerBody")}</p>
          <Button asChild><Link href="/learn">{t("bannerCta")}</Link></Button>
        </div>
        <GraduationCap className="size-14 shrink-0 text-brand-dark" aria-hidden />
      </Card>

      <Card className={`${styles.utilities} p-5`} role="region" aria-labelledby="home-utilities-title" data-testid="home-utilities">
        <CardTitle id="home-utilities-title">{t("utilitiesTitle")}</CardTitle>
        <div className={styles.utilityGrid} data-testid="home-utility-grid">
          <Link href={learnHref} className={styles.learnCard} prefetch={resume?.state === "resume" ? false : undefined}
            data-testid="home-learn-card" data-home-state={resume?.state}>
            <span className={styles.learnPlay} data-testid="home-learn-play" aria-hidden>
              <ChinishIcon name="player-play" />
            </span>
            <span className={styles.utilityTitle}>{t("learnNow")}</span>
            <span className={styles.utilityDesc} data-testid={lesson ? "home-learn-lesson" : undefined}>{learnDescription}</span>
            {resume?.state === "resume" && <span className={styles.utilityDesc} data-testid="home-learn-progress">
              {t("continueLearningProgress", { answered: resume.answered, total: resume.total, percent: resume.percent })}
            </span>}
            {learnAction && <span className={`${styles.utilityDesc} ${resume?.state === "guest" ? styles.signInAction : ""}`}>{learnAction}</span>}
          </Link>
          <div className={styles.utilityStack} data-testid="home-utility-stack">
            <Link href="/review" className={styles.utilityCard}>
              <span className={styles.utilityMark} aria-hidden><BookOpen className="size-5" /></span>
              <span className={styles.utilityCopy}>
                <span className={styles.utilityTitle}>{nav("review")}</span>
                <span className={styles.utilityDesc}>
                  <span className={styles.titleDesktop}>{t("reviewDescription")}</span>
                  <span className={styles.titleMobile}>{t("reviewDescriptionShort")}</span>
                </span>
              </span>
            </Link>
            <Link href="/exam" className={styles.utilityCard}>
              <span className={styles.utilityMark} aria-hidden><ClipboardList className="size-5" /></span>
              <span className={styles.utilityCopy}>
                <span className={styles.utilityTitle}>{nav("exam")}</span>
                <span className={styles.utilityDesc}>
                  <span className={styles.titleDesktop}>{t("examDescription")}</span>
                  <span className={styles.titleMobile}>{t("examDescriptionShort")}</span>
                </span>
              </span>
            </Link>
          </div>
        </div>
      </Card>

      {history.length > 0 && (
      <Card className={`${styles.history} p-5`} role="region" aria-labelledby="home-history-title" data-testid="home-history-panel">
        <h2 id="home-history-title" className={styles.utilityTitle}>{t("lookupHistory")}</h2>
          <ul className={styles.historyList}>
            {history.map((item) => (
              <li key={item.wordId} className={styles.historyRow}>
                <div className={styles.historyText}>
                  <Link href={wordHref(item.hanzi)} className={styles.historyWord}>
                    {item.hanzi}
                    {item.pinyin ? ` [${item.pinyin}]` : ""}
                  </Link>
                  <span className={styles.historyMeta}>
                    {" · "}
                    <time dateTime={item.lookedUpAt}>
                      {timeFormat.format(new Date(item.lookedUpAt))}
                    </time>
                  </span>
                </div>
                <div className={styles.historyActions}>
                  <SpeakButton text={item.hanzi} compact variant="pill" />
                  <SaveButton
                    wordId={item.wordId}
                    wordHref={wordHref(item.hanzi)}
                    initialSaved={savedIds?.has(item.wordId) ?? false}
                    signedIn={signedIn}
                    compact
                    variant="pill"
                    pending={signedIn && savedIds === null && !saveError}
                  />
                </div>
              </li>
            ))}
          </ul>
        {saveError ? <span className={styles.utilityDesc}>{t("historySaveUnavailable")}</span> : null}
      </Card>
      )}
    </>
  );
}
