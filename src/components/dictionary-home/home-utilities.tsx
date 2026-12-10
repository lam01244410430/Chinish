"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useDictionaryHistory } from "@/lib/dictionary-history";
import styles from "@/app/dictionary-home.module.css";
import { ChinishIcon } from "../chinish-icons";
import { SaveButton } from "../save-button";
import { SpeakButton } from "../speak-button";

// Recents and detailed history share the local store. Save state comes
// from a bounded batch status call, with pending and retry states per row.
export function HomeUtilities({ signedIn, locale }: { signedIn: boolean; locale: string }) {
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

  return (
    <>
      <section className={styles.banner} aria-labelledby="home-banner-title" data-testid="home-banner">
        <div className={styles.bannerCopy}>
          <h2 id="home-banner-title" className={styles.bannerTitle}>{t("bannerTitle")}</h2>
          <p className={styles.bannerBody}>{t("bannerBody")}</p>
          <Link className={styles.bannerCta} href="/learn">{t("bannerCta")}</Link>
        </div>
        <span className={styles.bannerHan} aria-hidden>学 汉 词</span>
      </section>

      <section className={styles.utilities} aria-labelledby="home-utilities-title" data-testid="home-utilities">
        <h2 id="home-utilities-title" className={styles.cardTitle}>{t("utilitiesTitle")}</h2>
        <div className={styles.utilityGrid} data-testid="home-utility-grid">
          <Link href="/learn" className={styles.learnCard}>
            <span className={styles.learnHan} aria-hidden><span>学</span><span>词</span></span>
            <span className={styles.learnPlay} data-testid="home-learn-play" aria-hidden>
              <ChinishIcon name="player-play" />
            </span>
            <span className={styles.utilityTitle}>{t("learnNow")}</span>
            <span className={styles.utilityDesc}>{t("learnDescription")}</span>
          </Link>
          <div className={styles.utilityStack} data-testid="home-utility-stack">
            <Link href="/review" className={styles.utilityCard}>
              <span className={styles.utilityMark} aria-hidden>汉</span>
              <span className={styles.utilityCopy}>
                <span className={styles.utilityTitle}>{nav("review")}</span>
                <span className={styles.utilityDesc}>
                  <span className={styles.titleDesktop}>{t("reviewDescription")}</span>
                  <span className={styles.titleMobile}>{t("reviewDescriptionShort")}</span>
                </span>
              </span>
            </Link>
            <Link href="/exam" className={styles.utilityCard}>
              <span className={styles.utilityMark} aria-hidden>试</span>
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
      </section>

      <section className={`${styles.history} card p-4`} aria-labelledby="home-history-title" data-testid="home-history-panel">
        <h2 id="home-history-title" className={styles.utilityTitle}>{t("lookupHistory")}</h2>
        {history.length === 0 ? (
          <span className={styles.utilityDesc}>{t("recentsEmpty")}</span>
        ) : (
          <ul className={styles.historyList}>
            {history.map((item) => (
              <li key={item.wordId} className={styles.historyRow}>
                <div className={styles.historyText}>
                  <Link href={`/dictionary/${item.wordId}`} className={styles.historyWord}>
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
        )}
        {saveError ? <span className={styles.utilityDesc}>{t("historySaveUnavailable")}</span> : null}
      </section>
    </>
  );
}
