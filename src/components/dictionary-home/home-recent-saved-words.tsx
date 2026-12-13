import Link from "next/link";
import { wordHref } from "@/lib/word-url";
import { getTranslations } from "next-intl/server";
import styles from "@/app/dictionary-home.module.css";
import type { HomeRecentSavedWordsResult } from "@/server/review";

export async function HomeRecentSavedWords({ result }: { result: HomeRecentSavedWordsResult }) {
  const t = await getTranslations("dictionaryHome");
  const nav = await getTranslations("nav");
  const guest = result.state === "guest";
  const note = result.state === "unavailable" ? "recentSavedWordsUnavailable"
    : result.state === "guest" ? "recentSavedWordsGuest" : null;
  return (
    <section className={`${styles.recentSavedWords} card p-4`} aria-labelledby="home-recent-saved-words-title"
      data-testid="home-recent-saved-words" data-home-state={result.state}>
      <h2 id="home-recent-saved-words-title" className={styles.cardTitle}>{t("recentSavedWordsTitle")}</h2>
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
        ) : note ? <p className={styles.sectionNote}>{t(note)}</p> : null}
        <Link className={styles.newCardAction} href={guest ? "/login?next=%2F%23home-recent-saved-words-title" : "/review"}
          data-testid="home-recent-saved-action">
          {nav(guest ? "login" : "review")}
        </Link>
      </div>
    </section>
  );
}
