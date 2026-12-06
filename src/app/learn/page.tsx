import { Lock } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUserPage } from "@/lib/session";
import { getPath, getPracticeWord } from "@/server/path";
import { LearnPath } from "@/components/learn-path";

export default async function LearnPage({ searchParams }: { searchParams: Promise<{ level?: string }> }) {
  const userId = await requireUserPage("/learn");
  const t = await getTranslations("learn");
  const path = await getPath(userId);
  const wanted = Number((await searchParams).level);
  const current = path.levels.find((l) => l.units.some((u) => u.status === "unlocked")) ?? path.levels[0]!;
  const level = path.levels.find((l) => l.level === wanted) ?? current;
  const firstUnlockedId = level.units.flatMap((u) => u.lessons).find((l) => l.status === "unlocked")?.id;
  const practiceWord = level.playable && firstUnlockedId ? await getPracticeWord(firstUnlockedId) : null;

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <h1 className="text-2xl font-extrabold">{t("title")}</h1>
      <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="HSK">
        {path.levels.map((l) => (
          <Link
            key={l.level}
            href={`/learn?level=${l.level}`}
            aria-current={l.level === level.level ? "page" : undefined}
            className={`min-h-11 shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-bold ${l.level === level.level ? "border-brand bg-brand text-white" : "border-line bg-white text-ink hover:border-brand"} ${l.playable ? "" : "opacity-60"}`}
          >
            HSK {l.label}{l.playable ? ` · ${l.progressPct}%` : ""}
          </Link>
        ))}
      </nav>

      {!level.playable ? (
        <div className="card flex flex-col items-center gap-2 px-6 py-14 text-center">
          <Lock size={36} className="text-line" aria-hidden />
          <h2 className="text-lg font-bold">HSK {level.label} — {t("comingSoon")}</h2>
          <p className="text-sm text-muted">{t("comingSoonDesc")}</p>
        </div>
      ) : (
        <LearnPath level={level} practiceWord={practiceWord} />
      )}
    </div>
  );
}
