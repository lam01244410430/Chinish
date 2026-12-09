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

// The dictionary IS the landing page: guests and signed-in users alike land
// here (no redirect to /learn, no hero/intro cards). The three home loaders
// run in parallel and fail independently, so one bad source never blanks
// the page; the footer attribution stays on every render.
export default async function Home() {
  const userId = await currentUserId();
  const locale = await getLocale();
  const t = await getTranslations("dictionaryHome");
  const tSearch = await getTranslations("dictionarySearch");
  const [hsk, community, exam] = await Promise.all([
    getHskCounts(),
    getHomeCommunity(userId),
    getHomeExamBoard(),
  ]);
  return (
    <div data-dictionary-wide data-home-landing className={styles.landing}>
      <section className={styles.search}>
        <SearchBox variant="home" />
        <p className={styles.clearNote}>{tSearch("clearNote")}</p>
      </section>

      <div className={styles.grid}>
        <div className={styles.left}>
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
        </div>

        <div className={styles.center}>
          <HomeUtilities signedIn={userId !== null} locale={locale} />
          <HomeCommunity initial={community} signedIn={userId !== null} />
        </div>

        <div className={styles.right}>
          <HomeStreak />
          <HomeExamBoard initial={exam} />
        </div>
      </div>

      <section className={styles.animationNotes} aria-labelledby="home-animation-title">
        <h2 id="home-animation-title">{t("animationTitle")}</h2>
        <ul>
          <li>{t("animationFlame")}</li>
          <li>{t("animationControls")}</li>
          <li>{t("animationFlashcard")}</li>
        </ul>
      </section>
    </div>
  );
}
