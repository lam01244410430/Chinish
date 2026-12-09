"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { isHanLookupLabel, useDictionaryHistory } from "@/lib/dictionary-history";
import styles from "@/app/dictionary-home.module.css";
import { ChinishIcon } from "../chinish-icons";

// Left-column "Lịch sử" (desktop) / "Tra cứu gần đây" (mobile): the last 4
// Han-only lookups from the local history store, each with a detail link and
// a remove button. The same store feeds the utilities history panel, so a
// removal here syncs there too. Empty history is an honest empty state.
export function HomeRecents() {
  const t = useTranslations("dictionaryHome");
  const { items, remove } = useDictionaryHistory();
  const recents = items.filter((item) => isHanLookupLabel(item.hanzi)).slice(0, 4);
  return (
    <section className={`${styles.recents} card p-4`} aria-labelledby="home-recents-title" data-testid="home-recents">
      <h2 id="home-recents-title" className={styles.cardTitle}>
        <span className={styles.titleDesktop}>{t("history")}</span>
        <span className={styles.titleMobile}>{t("recents")}</span>
      </h2>
      {recents.length === 0 ? (
        <p className={styles.sectionNote}>{t("recentsEmpty")}</p>
      ) : (
        <ul className={styles.recentChips}>
          {recents.map((item) => (
            <li key={item.wordId} className={styles.recentChip}>
              <Link href={`/dictionary/${item.wordId}`} className={styles.recentLookup}>
                <ChinishIcon name="search" size={16} aria-hidden />
                <span className="hanzi">{item.hanzi}</span>
              </Link>
              <button
                type="button"
                onClick={() => remove(item.wordId)}
                className={styles.recentRemove}
                aria-label={t("removeRecent", { hanzi: item.hanzi })}
              >
                <ChinishIcon name="x" size={16} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
