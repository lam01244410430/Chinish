import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import styles from "@/app/dictionary-home.module.css";
import type { HomeWordOfDayResult } from "@/server/home-word-of-day";

export async function HomeWordOfDay({ result }: { result: HomeWordOfDayResult }) {
  const [t, locale, format] = await Promise.all([getTranslations("dictionaryHome"), getLocale(), getFormatter()]);
  return (
    <section className={`${styles.wordOfDay} card p-4`} aria-labelledby="home-word-of-day-title"
      data-testid="home-word-of-day" data-home-state={result.state}>
      <h2 id="home-word-of-day-title" className={styles.cardTitle}>{t("wordOfDayTitle")}</h2>
      {result.state === "ready" ? (
        <div className={styles.newCardBody}>
          <time dateTime={result.date} className={styles.sectionNote}>
            {format.dateTime(new Date(`${result.date}T00:00:00.000Z`), { dateStyle: "medium", timeZone: "UTC" })}
          </time>
          <div className={styles.dailyWordHead}>
            <Link href={`/dictionary/${result.word.id}`} className={styles.newCardAction}
              data-testid="home-daily-word-link" data-word-id={result.word.id}>
              <span lang="zh" className="hanzi text-xl">{result.word.simplified}</span>
            </Link>
            {result.word.pinyin && <span className={styles.sectionNote} lang="zh-Latn">{result.word.pinyin}</span>}
            <span className={styles.dailyWordLevel}>HSK {result.word.level === 7 ? "7–9" : result.word.level}</span>
          </div>
          <p data-testid="home-daily-word-gloss">
            {/* Chinese UI is a Chinese–English dictionary: English gloss (Lam 2026-12-11 18:30). */}
            {(locale === "vi" ? result.word.glossVi : result.word.glossEn) ?? t("wordOfDayNoGloss")}
          </p>
          {result.example ? (
            <div className={styles.dailyWordExample} data-testid="home-daily-word-example" data-example-id={result.example.id}>
              <p lang="zh" className="hanzi">{result.example.textZh}</p>
              {result.example.pinyin && <p className={styles.sectionNote} lang="zh-Latn">{result.example.pinyin}</p>}
              {locale === "vi" && result.example.translationVi && <p className={styles.sectionNote}>{result.example.translationVi}</p>}
              {(locale === "en" || locale === "zh") && result.example.translationEn && <p className={styles.sectionNote}>{result.example.translationEn}</p>}
            </div>
          ) : <p className={styles.sectionNote} data-testid="home-daily-word-no-example">{t("wordOfDayNoExample")}</p>}
        </div>
      ) : <p className={styles.sectionNote}>{t(result.state === "empty" ? "wordOfDayEmpty" : "wordOfDayUnavailable")}</p>}
    </section>
  );
}
