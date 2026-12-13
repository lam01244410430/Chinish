import { getFormatter, getTranslations } from "next-intl/server";
import { GameUsageTable } from "@/components/admin/learning/game-usage-table";
import { ReviewChart } from "@/components/admin/learning/review-chart";
import { Badge } from "@/components/admin/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { requireAdminPage } from "@/lib/admin-page";
import { getGameStats } from "@/server/admin-games";

export default async function AdminGamesPage() {
  await requireAdminPage("games", "/admin/games");
  const [t, format, stats] = await Promise.all([getTranslations("admin.games"), getFormatter(), getGameStats()]);
  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <Badge variant="outline">{t("web")}</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </header>
      <Card className="min-w-0">
        <CardHeader><CardTitle>{t("usage")}</CardTitle><CardDescription>{t("usageDescription")}</CardDescription></CardHeader>
        <CardContent><GameUsageTable rows={stats.exercises} /></CardContent>
      </Card>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>{t("reviews")}</CardTitle>
            <CardDescription>{t("reviewDescription", { count: stats.reviews })}</CardDescription>
          </CardHeader>
          <CardContent className="px-2 sm:px-6"><ReviewChart activity={stats.activity} metric="reviews" /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("states")}</CardTitle><CardDescription>{t("statesDescription")}</CardDescription></CardHeader>
          <CardContent>
            <dl className="divide-y">
              {stats.cards.map(({ state, count }) => (
                <div key={state} className="flex justify-between gap-3 py-3 text-sm">
                  <dt className="text-muted-foreground">{t(`state.${state}`)}</dt>
                  <dd className="font-semibold tabular-nums">{format.number(count)}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </div>
      <Card className="min-w-0">
        <CardHeader><CardTitle>{t("retention")}</CardTitle><CardDescription>{t("retentionDescription")}</CardDescription></CardHeader>
        <CardContent className="px-2 sm:px-6">
          {stats.activity.some((day) => day.eligible > 0) ? <ReviewChart activity={stats.activity} metric="retention" />
            : <p className="px-4 text-sm text-muted-foreground sm:px-0">{t("emptyRetention")}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
