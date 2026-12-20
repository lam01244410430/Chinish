import Link from "next/link";
import { wordHref } from "@/lib/word-url";
import { getTranslations } from "next-intl/server";
import styles from "@/app/dictionary-home.module.css";
import { Bookmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import type { HomeRecentSavedWordsResult } from "@/server/review";

export async function HomeRecentSavedWords({ result }: { result: HomeRecentSavedWordsResult }) {
  const t = await getTranslations("dictionaryHome");
  const nav = await getTranslations("nav");
  const guest = result.state === "guest";
  const note = result.state === "unavailable" ? "recentSavedWordsUnavailable"
    : result.state === "guest" ? "recentSavedWordsGuest" : "savedEmpty";
  return (
    <Card className={`${styles.recentSavedWords} p-5`} role="region" aria-labelledby="home-recent-saved-words-title"
      data-testid="home-recent-saved-words" data-home-state={result.state}>
      <CardTitle id="home-recent-saved-words-title" className="flex items-center gap-2"><Bookmark className="size-5 shrink-0 text-brand-dark" aria-hidden />{t("recentSavedWordsTitle")}</CardTitle>
      <div className={styles.newCardBody}>
        {result.state === "ready" ? (
          <ul className={styles.newCardList} data-testid="home-recent-saved-list">
            {result.words.map((word) => (
              <li key={word.id}>
                <Link href={wordHref(word.simplified, word.pinyinNumbered, word.traditional)} data-testid="home-recent-saved-word" data-word-id={word.id}>
                  <span className="hanzi font-semibold" lang="zh">{word.simplified}</span>
                  {word.pinyin && <span className={styles.sectionNote} lang="zh-Latn">{word.pinyin}</span>}
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className={styles.sectionNote}>{t(note)}</p>}
        <Button asChild variant="secondary" size="sm" className="justify-self-start"><Link href={guest ? "/login?next=%2F%23home-recent-saved-words-title" : "/review"}
          data-testid="home-recent-saved-action">
          {nav(guest ? "login" : "review")}
        </Link></Button>
      </div>
    </Card>
  );
}
