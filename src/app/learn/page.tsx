import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUserPage } from "@/lib/session";
import { db } from "@/server/db";
import { getPath, getPracticeWord } from "@/server/path";
import { LearnPath, WorldTeaser } from "@/components/learn-path";
import { MotionToggle } from "@/components/motion-toggle";
import { worldForLevel } from "@/lib/learn-worlds";

export default async function LearnPage({ searchParams }: { searchParams: Promise<{ level?: string }> }) {
  const userId = await requireUserPage("/learn");
  const t = await getTranslations("learn");
  const path = await getPath(userId);
  const wanted = Number((await searchParams).level);
  const current = path.levels.find((l) => l.units.some((u) => u.status === "unlocked")) ?? path.levels[0]!;
  const level = path.levels.find((l) => l.level === wanted) ?? current;
  const firstUnlockedId = level.units.flatMap((u) => u.lessons).find((l) => l.status === "unlocked")?.id;
  const practiceWord = level.playable && firstUnlockedId ? await getPracticeWord(firstUnlockedId) : null;
  const user = await db.user.findUnique({ where: { id: userId }, select: { motionEnabled: true } });
  const world = worldForLevel(level.level);

  return (
    <div className="mx-auto flex w-full max-w-[1060px] flex-col gap-5" data-learn-root data-world={world.id}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">{t("title")}</h1>
          <p className="mt-1 text-xs font-bold text-muted">
            {t("mapLabel")}: <span className="text-ink">{t(world.nameKey)}</span>
          </p>
        </div>
        <MotionToggle serverValue={user?.motionEnabled ?? null} />
      </div>
      <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="HSK">
        {path.levels.map((l) => (
          <Link
            key={l.level}
            href={`/learn?level=${l.level}`}
            aria-current={l.level === level.level ? "page" : undefined}
            className={`min-h-11 shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-bold ${l.level === level.level ? "border-brand bg-brand text-white" : "border-line bg-white text-ink hover:border-brand"} ${l.playable ? "" : "opacity-60"}`}
          >
            HSK {l.label}
            {l.playable ? ` · ${l.progressPct}%` : ""}
          </Link>
        ))}
      </nav>

      {!level.playable ? <WorldTeaser level={level} /> : <LearnPath level={level} practiceWord={practiceWord} />}
    </div>
  );
}
