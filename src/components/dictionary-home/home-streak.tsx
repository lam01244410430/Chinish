"use client";

import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { useDictionaryStreak } from "@/lib/dictionary-history";
import styles from "@/app/dictionary-home.module.css";
import { ChinishIcon } from "../chinish-icons";
import { StreakFlame } from "./streak-flame";

const WEEKDAY_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

// Right column "Chuỗi tra từ": live streak from the local day-keys store
// (useDictionaryStreak), week row Monday–Sunday, and the next-milestone
// progress. Empty history is an honest empty state with an unlit flame; no
// server snapshot, no sample streak.
export function HomeStreak() {
  const t = useTranslations("dictionaryHome");
  const streak = useDictionaryStreak();
  const { count, litToday, hasHistory, nextMilestone, remainingDays, milestoneJustReached, week } = streak;
  // Week complete (Mon–Sun all lit): the Sunday cell gets the stronger
  // milestone pop. Computed here, not in CSS, so it only fires on a real
  // complete week.
  const isWeekComplete = week.length === 7 && week.every((day) => day.lit);

  let message: string;
  let messageClass = styles.streakMessage;
  if (!hasHistory) {
    message = t("streakEmpty");
    messageClass = `${styles.streakMessage} ${styles.streakMessageEmpty}`;
  } else if (litToday && milestoneJustReached) {
    message = t("streakMilestone", { count });
  } else if (litToday) {
    message = t("streakLit");
  } else {
    message = t("streakUnlit");
  }

  return (
    <section className={`${styles.streak} card p-4`} aria-labelledby="home-streak-title" data-testid="home-streak">
      <h2 id="home-streak-title" className={styles.cardTitle}>{t("streakTitle")}</h2>
      <div className={styles.streakTop}>
        <p className={messageClass} role="status">{message}</p>
        <StreakFlame streak={streak} />
      </div>
      <ol className={styles.weekRow}>
        {week.map((day, i) => (
          <li
            key={day.date}
            className={`${styles.weekDay} ${day.isToday ? styles.weekDayToday : ""} ${isWeekComplete && i === 6 ? styles.weekDayMilestone : ""}`}
            style={{ "--i": i } as CSSProperties}
          >
            <span
              key={`${day.date}-${day.lit ? "lit" : "unlit"}`}
              className={`${styles.weekDayFlame} ${day.lit ? styles.weekDayFlameLit : styles.weekDayFlameUnlit}`}
              title={t(day.lit ? "streakDayLit" : "streakDayUnlit", { day: WEEKDAY_LABELS[i] ?? "" })}
              aria-label={t(day.lit ? "streakDayLit" : "streakDayUnlit", { day: WEEKDAY_LABELS[i] ?? "" })}
            >
              <ChinishIcon name={day.lit ? "flame-filled" : "flame"} size={24} aria-hidden />
            </span>
            {WEEKDAY_LABELS[i]}
          </li>
        ))}
      </ol>
      {hasHistory && nextMilestone !== null ? (
        <div className={styles.milestone}>
          <p className={styles.milestoneLabel}>{t("streakNextMilestone", { count: nextMilestone })}</p>
          <div className={styles.progressTrack} role="progressbar" aria-valuenow={count} aria-valuemin={0} aria-valuemax={nextMilestone}>
            <div className={styles.progressFill} style={{ width: `${Math.min(100, (count / nextMilestone) * 100)}%` }} />
          </div>
          <p className={styles.progressText}>{t("streakProgress", { count, target: nextMilestone, remaining: remainingDays })}</p>
        </div>
      ) : hasHistory ? (
        <p className={styles.progressText}>{t("streakComplete")}</p>
      ) : null}
    </section>
  );
}
