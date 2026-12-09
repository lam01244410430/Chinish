"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useDictionaryHistory } from "@/lib/dictionary-history";
import styles from "@/app/dictionary-home.module.css";
import { SaveButton } from "../save-button";
import { SpeakButton } from "../speak-button";

// Centre column: the empty banner slot, the utilities cards, and the local
// "Lịch sử tra từ" panel. The banner is a placeholder for future content —
// no link, image, or ad. Học ngay links to /learn (which handles its own
// auth redirect); Từ vựng links to the flashcard review. The history panel
// reads the same local store as the recents card, with real Nghe/Lưu
// buttons per row. Save state comes from a bounded batch status call; while
// it is pending the buttons are disabled rather than showing a wrong state,
// and on error the history stays usable and saving can retry.
export function HomeUtilities({ signedIn, locale }: { signedIn: boolean; locale: string }) {
  const t = useTranslations("dictionaryHome");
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
    <div className={styles.utilities} data-testid="home-utilities">
      <section className={`${styles.banner} card`} aria-label={t("bannerTitle")}>
        <p className={styles.bannerTitle}>{t("bannerTitle")}</p>
        <p className={styles.bannerBody}>{t("bannerBody")}</p>
      </section>

      <section className="card p-4" aria-labelledby="home-utilities-title">
        <h2 id="home-utilities-title" className={styles.cardTitle}>{t("utilitiesTitle")}</h2>
        <div className={styles.utilityStack}>
          <Link href="/learn" className={styles.utilityCard}>
            <span className={styles.utilityTitle}>{t("learnNow")}</span>
            <span className={styles.utilityDesc}>{t("learnDescription")}</span>
          </Link>
          <Link href="/review" className={styles.utilityCard}>
            <span className={styles.utilityMark} aria-hidden>汉</span>
            <span className={styles.utilityTitle}>{t("vocabulary")}</span>
            <span className={styles.utilityDesc}>{t("reviewDescription")}</span>
          </Link>
          <div className={styles.utilityCard} data-testid="home-history-panel">
            <span className={styles.utilityTitle}>{t("lookupHistory")}</span>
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
          </div>
        </div>
      </section>
    </div>
  );
}
