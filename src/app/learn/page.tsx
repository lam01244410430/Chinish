import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { requireUserPage } from "@/lib/session";
import { db } from "@/server/db";
import { getPath, getPracticeWord } from "@/server/path";
import { LearnPath } from "@/components/learn-path";
import { LearnMap } from "@/components/learn-map";
import { LearnSkeleton } from "@/components/learn-skeleton";
import { Button } from "@/components/ui/button";

export default async function LearnPage({ searchParams }: { searchParams: Promise<{ level?: string }> }) {
  const userId = await requireUserPage("/learn");
  const t = await getTranslations("common");
  return (
    <Suspense fallback={<LearnSkeleton label={t("loading")} />}>
      <LearnPageContent userId={userId} searchParams={searchParams} />
    </Suspense>
  );
}

async function LearnPageContent({ userId, searchParams }: { userId: string; searchParams: Promise<{ level?: string }> }) {
  const [path, user, params, t] = await Promise.all([
    getPath(userId),
    db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { motionOff: true, motionPreferenceSet: true },
    }),
    searchParams,
    getTranslations("learn"),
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
        <nav className="learn-world-tabs mt-3 flex flex-wrap gap-1.5 sm:gap-2" aria-label={t("hskLevels")}>
          {path.levels.map((world) => (
            <Button key={world.level} asChild size="sm" variant={world.level === level.level ? "primary" : "outline"}>
              <Link href={`/learn?level=${world.level}`} prefetch={false}
                aria-current={world.level === level.level ? "page" : undefined} data-upcoming={!world.playable || undefined}>
                {t("hskLevel", { level: world.label })}
              </Link>
            </Button>
          ))}
        </nav>
      }>
      <LearnPath level={level} firstUnlockedId={firstUnlockedId} practiceWord={practiceWord} />
    </LearnMap>
  );
}
