import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { ArrowRight, BookOpen, Layers3 } from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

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
      <Card className="relative min-w-0 bg-ds-paper" data-testid="home-search-hero">
        <CardHeader className="relative gap-2 sm:px-8 sm:pt-8">
          <Badge variant="brand"><BookOpen className="size-3.5" aria-hidden />{t("discovery.eyebrow")}</Badge>
          <h1 className="max-w-2xl text-ds-display font-bold tracking-tight lg:text-5xl">{t("heroTitle")}</h1>
          <p className="max-w-lg text-ds-body text-ds-muted">{t("heroDescription")}</p>
        </CardHeader>
        <CardContent className="relative flex flex-wrap items-center gap-2 sm:px-8 sm:pb-8">
          <div className="w-full min-w-0 max-w-2xl"><SearchBox variant="home" /></div>
          <Button variant="ghost" asChild>
            <Link href="/dictionary">{t("discovery.title")}<ArrowRight className="size-4" aria-hidden /></Link>
          </Button>
        </CardContent>
      </Card>

      <div className={styles.grid} data-testid="home-grid">
        <div className={styles.right} data-home-column="right">
          <HomeRecents />
          <Card className={styles.hskBands} role="region" aria-labelledby="home-hsk-title" data-testid="home-hsk-bands">
            <CardHeader>
              <CardTitle id="home-hsk-title" className="flex items-center gap-2">
                <Layers3 className="size-5 shrink-0 text-brand-dark" aria-hidden />{t("hskVocabulary")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {hsk.state === "ok" ? (
                <div className={styles.hskGrid}>
                  {hsk.bands.map((band) => (
                    <Button key={band.level} variant="outline" size="sm" asChild>
                      <Link href={`/dictionary?mode=results&level=${band.level}`} aria-label={t("hskCount", { level: band.label, count: band.count })}>
                        {t("hskLabel", { level: band.label })}
                      </Link>
                    </Button>
                  ))}
                </div>
              ) : (
                <p className={styles.sectionNote}>{t("hskUnavailable")}</p>
              )}
            </CardContent>
          </Card>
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
