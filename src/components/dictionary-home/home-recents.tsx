"use client";

import Link from "next/link";
import { wordHref } from "@/lib/word-url";
import { useTranslations } from "next-intl";
import { isHanLookupLabel, useDictionaryHistory } from "@/lib/dictionary-history";
import styles from "@/app/dictionary-home.module.css";
import { ChinishIcon } from "../chinish-icons";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";

// Left-column "Lịch sử" (desktop) / "Tra cứu gần đây" (mobile): the last 4
// Han-only lookups from the local history store, each with a detail link and
// a remove button. The same store feeds the utilities history panel, so a
// removal here syncs there too. No history, no section (no empty-state note).
export function HomeRecents() {
  const t = useTranslations("dictionaryHome");
  const { items, remove } = useDictionaryHistory();
  const recents = items.filter((item) => isHanLookupLabel(item.hanzi)).slice(0, 4);
  if (recents.length === 0) return null;
  return (
    <Card className={`${styles.recents} p-5`} role="region" aria-labelledby="home-recents-title" data-testid="home-recents">
      <CardTitle id="home-recents-title">
        <span className={styles.titleDesktop}>{t("history")}</span>
        <span className={styles.titleMobile}>{t("recents")}</span>
      </CardTitle>
      <ul className={styles.recentChips}>
          {recents.map((item) => (
            <li key={item.wordId} className={styles.recentChip}>
              <Link href={wordHref(item.hanzi)} className={styles.recentLookup}>
                <ChinishIcon name="search" size={16} aria-hidden />
                <span className="hanzi">{item.hanzi}</span>
              </Link>
              <Button variant="ghost" size="icon"
                onClick={() => remove(item.wordId)}
                className={styles.recentRemove}
                aria-label={t("removeRecent", { hanzi: item.hanzi })}
              >
                <ChinishIcon name="x" size={16} aria-hidden />
              </Button>
            </li>
          ))}
      </ul>
    </Card>
  );
}
