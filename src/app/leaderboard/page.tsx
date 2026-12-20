import Link from "next/link";
import { Medal, Shield, Trophy } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUserPage } from "@/lib/session";
import { getLeaderboard, leaderboardMetric } from "@/server/leaderboard";

const metrics = ["total", "today", "streak"] as const;
const medalVariants = ["warning", "muted", "brand"] as const;

export default async function LeaderboardPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const metric = leaderboardMetric((await searchParams).tab);
  const userId = await requireUserPage(`/leaderboard?tab=${metric}`);
  const [t, format, board] = await Promise.all([
    getTranslations("leaderboard"), getFormatter(), getLeaderboard(userId, metric),
  ]);
  const valueLabel = metric === "streak" ? t("days") : t("xp");

  return (
    <div className="mx-auto grid max-w-4xl gap-5">
      <Card className="bg-ds-paper">
        <CardHeader className="flex items-start gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-ds-control bg-ds-warning-soft text-ds-warning">
            <Trophy className="size-6" aria-hidden />
          </span>
          <div>
            <h1 className="text-ds-display font-extrabold tracking-tight">{t("title")}</h1>
            <CardDescription>{t("description")}</CardDescription>
          </div>
        </CardHeader>
      </Card>
      <nav className="grid grid-cols-3 gap-1 rounded-ds-control border border-ds-line bg-ds-paper p-1" aria-label={t("tabs")}>
        {metrics.map((tab) => (
          <Button key={tab} asChild variant={metric === tab ? "primary" : "ghost"} className="min-w-0 px-1 text-center">
            <Link href={`/leaderboard?tab=${tab}`} aria-current={metric === tab ? "page" : undefined}>{t(tab)}</Link>
          </Button>
        ))}
      </nav>
      {board.self && (
        <Card role="region" className="bg-brand-soft p-4 sm:p-5" data-testid="leaderboard-self" aria-label={t("yourRank", { rank: board.self.rank })}>
          <p className="flex items-center gap-2 font-bold text-brand-dark"><Medal className="size-5" aria-hidden />{t("yourRank", { rank: board.self.rank })}</p>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 wrap-anywhere font-semibold">{board.self.name}</span>
            <span className="tabular-nums">{format.number(board.self.value)} {valueLabel} · {t("passedCount", { n: board.self.lessonsPassed })}</span>
          </div>
          {!board.showOnLeaderboard && <p className="mt-2 text-sm text-brand-dark">{t("hidden")}</p>}
        </Card>
      )}
      {board.entries.length ? (
        <Card className="min-w-0 overflow-hidden">
          <table className="w-full text-sm tabular-nums" data-testid="leaderboard-table">
            <caption className="sr-only">{t("top50", { metric: t(metric) })}</caption>
            <thead className="border-b border-ds-line bg-ds-paper text-ds-caption text-ds-muted">
              <tr>
                <th scope="col" className="px-3 py-3 text-left sm:px-4">{t("rank")}</th>
                <th scope="col" className="px-2 py-3 text-left">{t("name")}</th>
                <th scope="col" className="px-2 py-3 text-right">{valueLabel}</th>
                <th scope="col" className="px-3 py-3 text-right sm:px-4">{t("passed")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ds-line">
              {board.entries.map((entry) => (
                <tr key={entry.userId} data-self={entry.userId === userId} className={entry.userId === userId ? "bg-brand-soft font-semibold" : "transition-colors hover:bg-ds-paper"}>
                  <td className="px-3 py-3 sm:px-4">
                    {entry.rank <= 3 ? (
                      <Badge variant={medalVariants[entry.rank - 1]} className="min-h-8 gap-1 px-2" aria-label={t("medal", { rank: entry.rank })}>
                        <Medal size={16} aria-hidden />{entry.rank}
                      </Badge>
                    ) : entry.rank}
                  </td>
                  <th scope="row" className="max-w-40 wrap-anywhere px-2 py-3 text-left font-medium sm:max-w-80">
                    {entry.name}
                    {entry.userId === userId && <span className="ms-1 text-brand-dark">{t("you")}</span>}
                  </th>
                  <td className="px-2 py-3 text-right">{format.number(entry.value)}</td>
                  <td className="px-3 py-3 text-right sm:px-4">{format.number(entry.lessonsPassed)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : <EmptyState title={t("emptyTitle")} description={t("emptyDescription")} icon={<Trophy className="size-6" />} />}
      <p className="text-sm text-ds-muted">{t("rankingNote")}</p>
      <Button asChild variant="outline" className="justify-self-start">
        <Link href="/profile"><Shield className="size-4" aria-hidden />{t("privacySettings")}</Link>
      </Button>
    </div>
  );
}
