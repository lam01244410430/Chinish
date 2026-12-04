import { Check, Lock, Star } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUserPage } from "@/lib/session";
import { getPath } from "@/server/path";

const OFFSETS = [0, 44, 72, 44, 0, -44, -72, -44];
const stars = (best: number | null) => (best == null ? 0 : best >= 1 ? 3 : best >= 0.9 ? 2 : best >= 0.8 ? 1 : 0);

export default async function LearnPage({ searchParams }: { searchParams: Promise<{ level?: string }> }) {
  const userId = await requireUserPage("/learn");
  const t = await getTranslations("learn");
  const path = await getPath(userId);
  const wanted = Number((await searchParams).level);
  const current = path.levels.find((l) => l.units.some((u) => u.status === "unlocked")) ?? path.levels[0]!;
  const level = path.levels.find((l) => l.level === wanted) ?? current;
  let n = 0;

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <h1 className="text-2xl font-extrabold">{t("title")}</h1>
      <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="HSK">
        {path.levels.map((l) => (
          <Link
            key={l.level}
            href={`/learn?level=${l.level}`}
            aria-current={l.level === level.level ? "page" : undefined}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-bold ${l.level === level.level ? "border-brand bg-brand text-white" : "border-line bg-white text-ink hover:border-brand"} ${l.playable ? "" : "opacity-60"}`}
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
        level.units.map((unit) => {
          const done = unit.lessons.filter((l) => l.status === "completed").length;
          return (
            <section key={unit.id} aria-label={t("unit", { n: unit.index })}>
              <div className={`flex items-center justify-between rounded-2xl px-5 py-4 text-white ${unit.status === "locked" ? "bg-slate-400" : unit.status === "completed" ? "bg-jade" : "bg-brand"}`}>
                <div>
                  <p className="text-xs font-semibold opacity-90">HSK {level.label}</p>
                  <h2 className="text-lg font-extrabold">{t("unit", { n: unit.index })}</h2>
                </div>
                <span className="text-sm font-bold">{t("done", { done, total: unit.lessons.length })}</span>
              </div>
              <ol className="flex flex-col items-center gap-4 py-6">
                {unit.lessons.map((lesson) => {
                  const offset = OFFSETS[n++ % OFFSETS.length];
                  const label = t("lesson", { n: lesson.index });
                  const s = stars(lesson.bestScore);
                  const base = "relative flex h-[68px] w-[68px] items-center justify-center rounded-full text-white";
                  return (
                    <li key={lesson.id} style={{ transform: `translateX(${offset}px)` }} className="flex flex-col items-center gap-1" data-status={lesson.status} data-testid="lesson-node">
                      {lesson.status === "locked" ? (
                        <span className={`${base} bg-slate-300 shadow-[0_5px_0_#94a3b8]`} aria-label={`${label} 🔒`} role="img"><Lock size={26} /></span>
                      ) : (
                        <Link
                          href={`/learn/lesson/${lesson.id}`}
                          aria-label={label}
                          className={`${base} transition active:translate-y-1 active:shadow-none ${lesson.status === "completed" ? "bg-gold shadow-[0_5px_0_#c48f00]" : "animate-bob bg-brand shadow-[0_5px_0_var(--color-brand-dark)]"}`}
                        >
                          {lesson.status === "completed" ? <Check size={30} strokeWidth={3} /> : <Star size={28} fill="currentColor" />}
                          {lesson.status === "unlocked" && (
                            <span className="absolute -top-9 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-extrabold whitespace-nowrap text-brand shadow-sm">{t("start")}</span>
                          )}
                        </Link>
                      )}
                      <span className="text-xs font-semibold text-muted">{label}</span>
                      {lesson.status === "completed" && (
                        <span className="flex gap-0.5" aria-label={`${s}/3`} role="img">
                          {[1, 2, 3].map((i) => <Star key={i} size={12} className={i <= s ? "text-gold" : "text-line"} fill="currentColor" />)}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })
      )}
    </div>
  );
}
