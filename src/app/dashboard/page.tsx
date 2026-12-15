import { Flame, Repeat, Target, Zap } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUserPage } from "@/lib/session";
import { getProgress } from "@/server/progress";

export default async function DashboardPage() {
  const userId = await requireUserPage("/dashboard");
  const t = await getTranslations("dash");
  const p = await getProgress(userId);
  const goalPct = Math.min(100, Math.round((p.xpToday / p.dailyGoal) * 100));
  const stats = [
    { icon: Flame, tone: "text-orange-500", label: t("streak"), value: p.streak, sub: t("longest", { n: p.longestStreak }), id: "streak" },
    { icon: Zap, tone: "text-gold", label: t("xp"), value: p.xp, id: "xp" },
    { icon: Repeat, tone: "text-brand", label: t("due"), value: p.reviewsDue, id: "due" },
    { icon: Target, tone: "text-jade", label: t("today"), value: p.reviewsToday, id: "today" },
  ];
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <h1 className="text-2xl font-extrabold">{t("title")}</h1>
      <section className="card p-5">
        <div className="mb-2 flex items-center justify-between text-sm font-bold">
          <span>{t("dailyGoal")}</span>
          <span className="text-muted">{p.xpToday} / {p.dailyGoal} XP</span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-paper" role="progressbar" aria-valuenow={goalPct} aria-valuemin={0} aria-valuemax={100} aria-label={t("dailyGoal")}>
          <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${goalPct}%` }} />
        </div>
        {goalPct >= 100 && <p className="mt-2 text-sm font-semibold text-jade-dark">{t("goalDone")}</p>}
      </section>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(({ icon: Icon, tone, label, value, sub, id }) => (
          <div key={id} className="card p-4" data-testid={`stat-${id}`}>
            <Icon className={tone} size={24} aria-hidden />
            <p className="mt-2 text-3xl font-extrabold">{value}</p>
            <p className="text-sm text-muted">{label}</p>
            {sub && <p className="text-xs text-muted">{sub}</p>}
          </div>
        ))}
      </div>
      <section className="card p-5">
        <h2 className="mb-4 font-bold">{t("levelProgress")}</h2>
        <ul className="space-y-4">
          {p.levels.map((l) => (
            <li key={l.level}>
              <div className="mb-1 flex justify-between text-sm">
                <span className="font-semibold">HSK {l.level}</span>
                <span className="text-muted">{l.lessonsDone}/{l.lessonsTotal} · {l.progressPct}%</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-paper" role="progressbar" aria-valuenow={l.progressPct} aria-valuemin={0} aria-valuemax={100} aria-label={`HSK ${l.level}`}>
                <div className="h-full rounded-full bg-jade" style={{ width: `${l.progressPct}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </section>
      <div className="flex flex-wrap gap-3">
        <Link href="/learn" className="btn btn-primary">{t("continueLearn")}</Link>
        <Link href="/leaderboard" className="btn btn-ghost">{t("leaderboard")}</Link>
        <Link href="/groups" className="btn btn-ghost">{t("groups")}</Link>
        <Link href="/materials" className="btn btn-ghost">{t("materials")}</Link>
        {p.reviewsDue > 0 && <Link href="/review" className="btn btn-jade">{t("startReview")} ({p.reviewsDue})</Link>}
      </div>
    </div>
  );
}
