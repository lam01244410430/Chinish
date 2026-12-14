import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUserPage } from "@/lib/session";
import { db } from "@/server/db";
import { getPath, getPracticeWord } from "@/server/path";
import { LearnPath } from "@/components/learn-path";
import { LearnMap } from "@/components/learn-map";

export default async function LearnPage({ searchParams }: { searchParams: Promise<{ level?: string }> }) {
  const userId = await requireUserPage("/learn");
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
    <LearnMap key={`${userId}:${level.level}`} userId={userId} motionPreference={user.motionPreferenceSet ? user.motionOff : null}
      chapterNumbers={level.units.length ? level.units.map((unit) => unit.index) : [1, 2, 3]}
      tabs={
        <nav className="learn-world-tabs" aria-label={t("hskLevels")}>
          {path.levels.map((world) => (
            <Link key={world.level} href={`/learn?level=${world.level}`} prefetch={false}
              aria-current={world.level === level.level ? "page" : undefined} data-upcoming={!world.playable || undefined}>
              {t("hskLevel", { level: world.label.replace("-", "–") })}
            </Link>
          ))}
        </nav>
      }>
      <LearnPath level={level} firstUnlockedId={firstUnlockedId} practiceWord={practiceWord} />
    </LearnMap>
  );
}
