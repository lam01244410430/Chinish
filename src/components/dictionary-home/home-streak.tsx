"use client";

import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { useDictionaryStreak } from "@/lib/dictionary-history";
import styles from "@/app/dictionary-home.module.css";
import { ChinishIcon } from "../chinish-icons";
import { StreakFlame } from "./streak-flame";
import { Card, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

// Right column "Chuỗi tra từ": live streak from the local day-keys store
// (useDictionaryStreak), week row Monday–Sunday, and the next-milestone
// progress. Empty history shows the unlit flame and week row only, no
// empty-state message; no server snapshot, no sample streak.
export function HomeStreak() {
  const t = useTranslations("dictionaryHome");
  const weekdays = t.raw("weekdays") as string[];
  const streak = useDictionaryStreak();
  const { count, litToday, hasHistory, nextMilestone, remainingDays, milestoneJustReached, week } = streak;
  // Week complete (Mon–Sun all lit): the Sunday cell gets the stronger
  // milestone pop. Computed here, not in CSS, so it only fires on a real
  // complete week.
  const isWeekComplete = week.length === 7 && week.every((day) => day.lit);

  let message: string | null = null;
  if (!hasHistory) {
    message = null;
  } else if (litToday && milestoneJustReached) {
    message = t("streakMilestone", { count });
  } else if (litToday) {
    message = t("streakLit");
  } else {
    message = t("streakUnlit");
  }

  return (
    <Card className={`${styles.streak} p-5`} role="region" aria-labelledby="home-streak-title" data-testid="home-streak">
      <CardTitle id="home-streak-title">{t("streakTitle")}</CardTitle>
      <div className={styles.streakTop}>
        {message && <p className={styles.streakMessage} role="status">{message}</p>}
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
              title={t(day.lit ? "streakDayLit" : "streakDayUnlit", { day: weekdays[i] ?? "" })}
              aria-label={t(day.lit ? "streakDayLit" : "streakDayUnlit", { day: weekdays[i] ?? "" })}
            >
              <ChinishIcon name={day.lit ? "flame-filled" : "flame"} size={24} aria-hidden />
            </span>
            {weekdays[i]}
          </li>
        ))}
      </ol>
      {hasHistory && nextMilestone !== null ? (
        <div className={styles.milestone}>
          <p className={styles.milestoneLabel}>{t("streakNextMilestone", { count: nextMilestone })}</p>
          <Progress className="mt-2" value={count} max={nextMilestone} aria-label={t("streakNextMilestone", { count: nextMilestone })} />
          <p className={styles.progressText}>{t("streakProgress", { count, target: nextMilestone, remaining: remainingDays })}</p>
        </div>
      ) : hasHistory ? (
        <p className={styles.progressText}>{t("streakComplete")}</p>
      ) : null}
    </Card>
  );
}
