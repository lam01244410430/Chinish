import { getFormatter, getTranslations } from "next-intl/server";
import { LeaderboardTabs } from "@/components/admin/leaderboard/leaderboard-tabs";
import { Card, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { requireAdminPage } from "@/lib/admin-page";
import { getAdminLeaderboardOverview } from "@/server/admin-leaderboard";

export default async function AdminLeaderboardPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  await requireAdminPage("leaderboard", "/admin/leaderboard");
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 128) : "";
  const [data, t, format] = await Promise.all([getAdminLeaderboardOverview(search), getTranslations("admin"), getFormatter()]);

  return (
    <div className="min-w-0 space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("modules.leaderboard")}</h1>
        <p className="text-sm text-muted-foreground">{t("leaderboard.description")}</p>
      </header>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {(["active", "optedIn", "visible", "hidden", "anomalies"] as const).map((key) => (
          <Card key={key} className="py-4">
            <CardHeader className="gap-2 px-4">
              <CardTitle className="text-sm leading-snug text-muted-foreground">{t(`leaderboard.counts.${key}`)}</CardTitle>
              <p className="text-2xl font-semibold tabular-nums">{format.number(data.counts[key])}</p>
            </CardHeader>
          </Card>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{t("leaderboard.policy")}</p>
      <LeaderboardTabs data={data} search={search} />
    </div>
  );
}
