import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { SearchBox } from "@/components/search-box";
import { currentUserId } from "@/server/auth";
import { getHomeCommunity, getHomeExamBoard, getHskCounts } from "@/server/dictionary-home";
import styles from "./dictionary-home.module.css";
import { HomeCommunity } from "@/components/dictionary-home/home-community";
import { HomeExamBoard } from "@/components/dictionary-home/home-exam-board";
import { HomeRecents } from "@/components/dictionary-home/home-recents";
import { HomeStreak } from "@/components/dictionary-home/home-streak";
import { HomeUtilities } from "@/components/dictionary-home/home-utilities";
import { HomeRecentSavedWords } from "@/components/dictionary-home/home-recent-saved-words";
import { HomeWordOfDay } from "@/components/dictionary-home/home-word-of-day";
import { getHomeContinueLearning, type HomeContinueLearning } from "@/server/path";
import { getHomeRecentSavedWords, type HomeRecentSavedWordsResult } from "@/server/review";
import { getHomeWordOfDay, type HomeWordOfDayResult } from "@/server/home-word-of-day";

// The dictionary IS the landing page: guests and signed-in users alike land
// here (no redirect to /learn). The home loaders
// run in parallel and fail independently, so one bad source never blanks
// the page; the footer attribution stays on every render.
export default async function Home() {
  const userId = await currentUserId();
  const locale = await getLocale();
  const t = await getTranslations("dictionaryHome");
  const [hsk, community, exam, resume, saved, dailyWord] = await Promise.all([
    getHskCounts(),
    getHomeCommunity(userId),
    getHomeExamBoard(),
    userId ? getHomeContinueLearning(userId).catch((): HomeContinueLearning => ({ state: "unavailable" })) : { state: "guest" } as const,
    userId ? getHomeRecentSavedWords(userId, 4).catch((): HomeRecentSavedWordsResult => ({ state: "unavailable" })) : { state: "guest" } as const,
    getHomeWordOfDay().catch((): HomeWordOfDayResult => ({ state: "unavailable" })),
  ]);
  return (
    <div data-dictionary-wide data-home-landing className={styles.landing}>
      <section className={styles.search}>
        <SearchBox variant="home" />
      </section>

      <div className={styles.grid} data-testid="home-grid">
        <div className={styles.right} data-home-column="right">
          <HomeRecents />
          <section className={`${styles.hskBands} card p-4`} aria-labelledby="home-hsk-title" data-testid="home-hsk-bands">
            <h2 id="home-hsk-title" className={styles.cardTitle}>{t("hskVocabulary")}</h2>
            {hsk.state === "ok" ? (
              <div className={styles.hskGrid}>
                {hsk.bands.map((band) => (
                  <Link
                    key={band.level}
                    href={`/dictionary?mode=results&level=${band.level}`}
                    className={styles.hskPill}
                    aria-label={t("hskCount", { level: band.label, count: band.count })}
                  >
                    HSK {band.label}
                  </Link>
                ))}
              </div>
            ) : (
              <p className={styles.sectionNote}>{t("hskUnavailable")}</p>
            )}
          </section>
          <HomeRecentSavedWords result={saved} />
        </div>

        <div className={styles.center} data-home-column="center">
          <HomeUtilities signedIn={userId !== null} locale={locale} resume={resume} />
          <HomeCommunity initial={community} signedIn={userId !== null} />
        </div>

        <div className={styles.left} data-home-column="left">
          <HomeStreak />
          <HomeExamBoard initial={exam} />
          <HomeWordOfDay result={dailyWord} />
        </div>
      </div>
    </div>
  );
}
