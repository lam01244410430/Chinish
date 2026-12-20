import Link from "next/link";
import { wordHref } from "@/lib/word-url";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import styles from "@/app/dictionary-home.module.css";
import { Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import type { HomeWordOfDayResult } from "@/server/home-word-of-day";

export async function HomeWordOfDay({ result }: { result: HomeWordOfDayResult }) {
  const [t, locale, format] = await Promise.all([getTranslations("dictionaryHome"), getLocale(), getFormatter()]);
  if (result.state === "empty") return null;
  const gloss = result.state === "ready"
    ? (locale === "vi" ? result.word.glossVi : locale === "en" ? result.word.glossEn : null)
    : null;
  return (
    <Card className={`${styles.wordOfDay} p-5`} role="region" aria-labelledby="home-word-of-day-title"
      data-testid="home-word-of-day" data-home-state={result.state}>
      <CardTitle id="home-word-of-day-title" className="flex items-center gap-2"><Sparkles className="size-5 shrink-0 text-brand-dark" aria-hidden />{t("wordOfDayTitle")}</CardTitle>
      {result.state === "ready" ? (
        <div className={styles.newCardBody}>
          <time dateTime={result.date} className={styles.sectionNote}>
            {format.dateTime(new Date(`${result.date}T00:00:00.000Z`), { dateStyle: "medium", timeZone: "UTC" })}
          </time>
          <div className={styles.dailyWordHead}>
            <Link href={wordHref(result.word.simplified, result.word.pinyinNumbered, result.word.traditional)} className={styles.newCardAction}
              data-testid="home-daily-word-link" data-word-id={result.word.id}>
              <span lang="zh" className="hanzi text-xl">{result.word.simplified}</span>
            </Link>
            {result.word.pinyin && <span className={styles.sectionNote} lang="zh-Latn">{result.word.pinyin}</span>}
            <Badge variant="muted">{t("hskLabel", { level: result.word.level === 7 ? "7-9" : result.word.level })}</Badge>
          </div>
          {gloss && <p data-testid="home-daily-word-gloss">{gloss}</p>}
          {result.example ? (
            <div className={styles.dailyWordExample} data-testid="home-daily-word-example" data-example-id={result.example.id.replace(/^tatoeba-/, "")}>
              <p lang="zh" className="hanzi">{result.example.textZh}</p>
              {result.example.pinyin && <p className={styles.sectionNote} lang="zh-Latn">{result.example.pinyin}</p>}
              {locale === "vi" && result.example.translationVi && <p className={styles.sectionNote}>{result.example.translationVi}</p>}
              {locale === "en" && result.example.translationEn && <p className={styles.sectionNote}>{result.example.translationEn}</p>}
            </div>
          ) : null}
        </div>
      ) : <p className={styles.sectionNote}>{t("wordOfDayUnavailable")}</p>}
    </Card>
  );
}
