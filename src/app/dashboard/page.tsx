import { ArrowRight, BookOpen, ChartNoAxesCombined, Flame, Repeat, Target, Zap } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { requireUserPage } from "@/lib/session";
import { getProgress } from "@/server/progress";

export default async function DashboardPage() {
  const userId = await requireUserPage("/dashboard");
  const t = await getTranslations("dash");
  const p = await getProgress(userId);
  const goalPct = Math.min(100, Math.round((p.xpToday / p.dailyGoal) * 100));
  const stats = [
    { icon: Flame, tone: "bg-ds-warning-soft text-ds-warning", label: t("streak"), value: p.streak, sub: t("longest", { n: p.longestStreak }), id: "streak" },
    { icon: Zap, tone: "bg-brand-soft text-brand-dark", label: t("xp"), value: p.xp, id: "xp" },
    { icon: Repeat, tone: "bg-ds-info-soft text-ds-info", label: t("due"), value: p.reviewsDue, id: "due" },
    { icon: Target, tone: "bg-ds-success-soft text-ds-success", label: t("today"), value: p.reviewsToday, id: "today" },
  ];
  return (
    <div className="mx-auto grid max-w-4xl gap-5">
      <Card className="bg-ds-paper">
        <CardHeader className="flex items-start gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-ds-control bg-brand-soft text-brand-dark">
            <ChartNoAxesCombined className="size-6" aria-hidden />
          </span>
          <div>
            <h1 className="text-ds-display font-extrabold tracking-tight">{t("title")}</h1>
            <CardDescription>{t("description")}</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 rounded-ds-control border border-ds-line bg-ds-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-bold"><Target className="size-4 text-brand-dark" aria-hidden />{t("dailyGoal")}</h2>
              <Badge variant="brand" className="tabular-nums">{t("xpGoal", { current: p.xpToday, target: p.dailyGoal })}</Badge>
            </div>
            <Progress value={goalPct} aria-label={t("dailyGoal")} />
            {goalPct >= 100 && <p className="text-sm font-semibold text-ds-success">{t("goalDone")}</p>}
          </div>
        </CardContent>
      </Card>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(({ icon: Icon, tone, label, value, sub, id }) => (
          <Card key={id} className="min-w-0 p-4" data-testid={`stat-${id}`}>
            <span className={`mb-3 grid size-9 place-items-center rounded-ds-control ${tone}`}><Icon className="size-5" aria-hidden /></span>
            <dt className="text-sm font-medium text-ds-muted">{label}</dt>
            <dd className="wrap-anywhere text-ds-display font-extrabold tabular-nums">{value}</dd>
            {sub && <dd className="text-ds-caption text-ds-muted">{sub}</dd>}
          </Card>
        ))}
      </dl>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><BookOpen className="size-5 text-brand-dark" aria-hidden />{t("levelProgress")}</CardTitle></CardHeader>
        <CardContent>
          {p.levels.length === 0 && <EmptyState title={t("emptyTitle")} description={t("emptyDescription")} icon={<BookOpen className="size-6" />} />}
          <ul className="grid gap-4">
            {p.levels.map((l) => (
              <li key={l.level}>
                <div className="mb-1.5 flex flex-wrap justify-between gap-x-2 text-sm">
                  <span className="font-semibold">{t("level", { level: l.level })}</span>
                  <span className="tabular-nums text-ds-muted">{t("levelCount", { done: l.lessonsDone, total: l.lessonsTotal, percent: l.progressPct })}</span>
                </div>
                <Progress value={l.progressPct} aria-label={t("level", { level: l.level })} />
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button asChild><Link href="/learn">{t("continueLearn")}<ArrowRight className="size-4" aria-hidden /></Link></Button>
        <Button asChild variant="outline"><Link href="/leaderboard">{t("leaderboard")}</Link></Button>
        <Button asChild variant="outline"><Link href="/groups">{t("groups")}</Link></Button>
        <Button asChild variant="outline"><Link href="/materials">{t("materials")}</Link></Button>
        {p.reviewsDue > 0 && <Button asChild variant="secondary"><Link href="/review">{t("startReview")} ({p.reviewsDue})</Link></Button>}
      </div>
    </div>
  );
}
