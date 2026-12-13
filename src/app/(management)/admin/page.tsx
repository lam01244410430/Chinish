import { getFormatter, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { BookOpen, ClipboardCheck, FileCheck2, MessageSquareText, RotateCcw, UsersRound } from "lucide-react";
import { Badge } from "@/components/admin/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { SignupChart } from "@/components/admin/signup-chart";
import { getAdminOverview } from "@/server/admin-overview";
import { requireAdminPage } from "@/lib/admin-page";
import { hasPermission } from "@/lib/admin-permissions";

const metrics = [
  ["users", UsersRound], ["lessons", ClipboardCheck], ["reviews", RotateCcw],
  ["exams", FileCheck2], ["contributions", MessageSquareText], ["words", BookOpen],
] as const;

export default async function AdminOverviewPage() {
  const actor = await requireAdminPage("workspace", "/admin");
  if (!hasPermission(actor.role, "overview")) redirect("/admin/community");
  const [t, format, summary] = await Promise.all([
    getTranslations("admin"), getFormatter(), getAdminOverview(),
  ]);

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Badge variant="outline">{t("overview.live")}</Badge>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">{t("modules.overview")}</h1>
        <p className="text-sm text-muted-foreground">{t("overview.description")}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map(([key, Icon]) => (
          <Card key={key} className="gap-2 py-4" data-testid={`admin-kpi-${key}`}>
            <CardHeader className="flex items-center justify-between gap-2 px-4">
              <CardTitle className="text-sm font-medium text-muted-foreground">{t(`overview.${key}`)}</CardTitle>
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground"><Icon className="size-4" aria-hidden /></span>
            </CardHeader>
            <CardContent className="px-4 text-2xl font-semibold tabular-nums">{format.number(summary[key])}</CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card className="min-w-0">
          <CardHeader><CardTitle>{t("overview.signups")}</CardTitle><CardDescription>{t("overview.signupsDescription")}</CardDescription></CardHeader>
          <CardContent className="px-3 sm:px-6"><SignupChart data={summary.signups} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("overview.dictionary")}</CardTitle><CardDescription>{t("overview.dictionaryDescription")}</CardDescription></CardHeader>
          <CardContent>
            <dl className="divide-y">
              {(["words", "senses", "examples", "terms"] as const).map((key) => (
                <div key={key} className="flex justify-between gap-3 py-3 text-sm">
                  <dt className="text-muted-foreground">{t(`overview.${key}`)}</dt>
                  <dd className="font-semibold tabular-nums">{format.number(summary[key])}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
