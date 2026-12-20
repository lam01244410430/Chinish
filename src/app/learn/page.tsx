import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUserPage } from "@/lib/session";
import { db } from "@/server/db";
import { getPath, getPracticeWord } from "@/server/path";
import { LearnPath } from "@/components/learn-path";
import { LearnMap } from "@/components/learn-map";
import { LearnPendingSkeleton } from "@/components/learn-skeleton";
import { buttonVariants } from "@/components/ui/button";

export default async function LearnPage({ searchParams }: { searchParams: Promise<{ level?: string }> }) {
  const userId = await requireUserPage("/learn");
  const [path, user, params, t, tc] = await Promise.all([
    getPath(userId),
    db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { motionOff: true, motionPreferenceSet: true },
    }),
    searchParams,
    getTranslations("learn"),
    getTranslations("common"),
  ]);
  const wanted = Number(params.level);
  const current = path.levels.find((l) => l.units.some((u) => u.status === "unlocked")) ?? path.levels[0]!;
  const level = path.levels.find((l) => l.level === wanted) ?? current;
  const firstUnlockedId = level.units.flatMap((u) => u.lessons).find((l) => l.status === "unlocked")?.id;
  const practiceWord = firstUnlockedId ? await getPracticeWord(firstUnlockedId) : null;

  return (
    <LearnMap key={`${userId}:${level.level}`} userId={userId} level={level.level} motionPreference={user.motionPreferenceSet ? user.motionOff : null}
      chapterNumbers={level.units.map((unit) => unit.index)}
      tabs={
        <nav className="learn-world-tabs relative mt-3 flex flex-wrap gap-1.5 sm:gap-2" aria-label={t("hskLevels")}>
          {path.levels.map((world) => (
            <Link key={world.level} href={`/learn?level=${world.level}`} prefetch={false}
              className={buttonVariants({ size: "sm", variant: world.level === level.level ? "primary" : "outline" })}
              aria-labelledby={`learn-level-${world.level}`}
              aria-current={world.level === level.level ? "page" : undefined} data-upcoming={!world.playable || undefined}>
              <span id={`learn-level-${world.level}`}>{t("hskLevel", { level: world.label })}</span>
              <LearnPendingSkeleton label={tc("loading")} />
            </Link>
          ))}
        </nav>
      }>
      <LearnPath level={level} firstUnlockedId={firstUnlockedId} practiceWord={practiceWord} />
    </LearnMap>
  );
}
