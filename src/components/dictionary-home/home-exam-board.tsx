"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { chinishAssets, type ChinishAvatar } from "@/components/chinish-icons";
import type { HomeExamBoardResult } from "@/server/dictionary-home";
import styles from "@/app/dictionary-home.module.css";
import { Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";

// Right column "Bảng xếp hạng thi thử". HSK reads real submitted attempts
// (see getHomeExamBoard for the cohort/ranking policy); HSKK/TOCFL/BCT/YCT
// have no attempt data in V1 and show no rows and no empty-state note.
// Scores are genuine correct/total fractions — never invented points.
const EXAMS = ["HSK", "HSKK", "TOCFL", "BCT", "YCT"] as const;
// The 12 offline Devin avatars (ChinishAvatar); the hash picks one
// deterministically per user id — no real identity is bound to a mockup name.
const AVATARS: ChinishAvatar[] = ["ink", "bamboo", "lantern", "moon", "peach", "cloud", "scholar", "lotus", "tea", "plum", "ocean", "spark"];

function avatarFor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  return chinishAssets.avatar(AVATARS[hash % AVATARS.length]!);
}

export function HomeExamBoard({ initial }: { initial: HomeExamBoardResult }) {
  const t = useTranslations("dictionaryHome");
  const [exam, setExam] = useState<(typeof EXAMS)[number]>("HSK");

  return (
    <Card className={`${styles.examBoard} p-5`} role="region" aria-labelledby="home-exam-title" data-testid="home-exam-board">
      <CardTitle id="home-exam-title" className="flex items-center gap-2"><Trophy className="size-5 shrink-0 text-brand-dark" aria-hidden />{t("examTitle")}</CardTitle>
      <div className={styles.examChips} role="group" aria-label={t("examTitle")}>
        {EXAMS.map((name) => (
          <Button
            key={name}
            size="sm"
            variant={exam === name ? "secondary" : "ghost"}
            aria-pressed={exam === name}
            onClick={() => setExam(name)}
          >
            {t(`exams.${name}`)}
          </Button>
        ))}
      </div>
      <div key={exam} className={styles.swap}>
        {exam === "HSK" ? (
          initial.state === "ok" ? (
            <ol className={styles.examList}>
              {initial.rows.map((row) => (
                <li key={row.userId} className={`${styles.examRow} ${row.rank === 1 ? styles.examRowRank1 : ""}`}>
                  <span
                    className={`${styles.medal} ${row.rank === 1 ? "bg-ds-warning-soft text-ds-warning" : "bg-ds-paper text-ds-muted"}`}
                    aria-label={t("examRank", { rank: row.rank })}
                  >
                    {row.rank}
                  </span>
                  <img
                    src={row.image ?? avatarFor(row.userId)}
                    alt=""
                    width={32}
                    height={32}
                    className={styles.examAvatar}
                    loading="lazy"
                  />
                  <span className={styles.examName}>
                    <span className={styles.examNameText}>{row.name}</span>
                    <span className={styles.examDetail}>
                      {t("hskLabel", { level: row.level >= 7 ? "7-9" : row.level })}
                    </span>
                  </span>
                  <span className={`${styles.examScore} ${row.rank === 1 ? styles.examScoreRank1 : ""}`}>
                    {row.correct}/{row.total}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className={styles.sectionNote}>{t(initial.state === "empty" ? "examEmpty" : "examUnavailable")}</p>
          )
        ) : <p className={styles.sectionNote}>{t("examEmpty")}</p>}
      </div>
      <div className={styles.examLinks}>
        <Button asChild size="sm" variant="secondary"><Link href="/exam">{t("examLink")}</Link></Button>
        <Button asChild size="sm" variant="ghost"><Link href="/leaderboard">{t("leaderboardLink")}</Link></Button>
      </div>
    </Card>
  );
}
