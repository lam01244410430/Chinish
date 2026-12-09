"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { chinishAssets, type ChinishAvatar } from "@/components/chinish-icons";
import type { HomeExamBoardResult } from "@/server/dictionary-home";
import styles from "@/app/dictionary-home.module.css";

// Right column "Bảng xếp hạng thi thử". HSK reads real submitted attempts
// (see getHomeExamBoard for the cohort/ranking policy); HSKK/TOCFL/BCT/YCT
// have no attempt data in V1 and show honest empty states. No D04 in V1.
// Scores are genuine correct/total fractions — never invented points.
const EXAMS = ["HSK", "HSKK", "TOCFL", "BCT", "YCT"] as const;
const MEDAL_COLORS = ["#ca8a04", "#9ca3af", "#b45309"];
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
    <section className={`${styles.examBoard} card p-4`} aria-labelledby="home-exam-title" data-testid="home-exam-board">
      <h2 id="home-exam-title" className={styles.cardTitle}>{t("examTitle")}</h2>
      <div className={styles.examChips} role="group" aria-label={t("examTitle")}>
        {EXAMS.map((name) => (
          <button
            key={name}
            type="button"
            className={styles.examChip}
            aria-pressed={exam === name}
            onClick={() => setExam(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div key={exam} className={styles.swap}>
        {exam === "HSK" ? (
          initial.state === "ok" ? (
            <ol className={styles.examList}>
              {initial.rows.map((row) => (
                <li key={row.userId} className={`${styles.examRow} ${row.rank === 1 ? styles.examRowRank1 : ""}`}>
                  <span
                    className={styles.medal}
                    style={{ backgroundColor: MEDAL_COLORS[row.rank - 1] ?? "#9ca3af" }}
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
                      HSK {row.level >= 7 ? "7–9" : row.level}
                    </span>
                  </span>
                  <span className={`${styles.examScore} ${row.rank === 1 ? styles.examScoreRank1 : ""}`}>
                    {row.correct}/{row.total}
                  </span>
                </li>
              ))}
            </ol>
          ) : initial.state === "empty" ? (
            <p className={styles.sectionNote}>{t("examEmpty", { exam: "HSK" })}</p>
          ) : (
            <p className={styles.sectionNote}>{t("examUnavailable")}</p>
          )
        ) : (
          <p className={styles.sectionNote}>{t("examEmpty", { exam })}</p>
        )}
      </div>
      <div className={styles.examLinks}>
        <Link href="/exam" className={styles.examLink}>{t("examLink")}</Link>
        <Link href="/leaderboard" className={styles.examLink}>{t("leaderboardLink")}</Link>
      </div>
    </section>
  );
}
