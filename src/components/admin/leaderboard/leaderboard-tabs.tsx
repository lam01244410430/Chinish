"use client";

import { useState, useTransition } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/admin/data-table";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Input } from "@/components/admin/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/admin/ui/tabs";
import type { getAdminLeaderboardOverview } from "@/server/admin-leaderboard";

type Overview = Awaited<ReturnType<typeof getAdminLeaderboardOverview>>;
type Score = Overview["boards"]["total"][number];
type Exam = Extract<Overview["exam"], { state: "ok" }>["rows"][number];
type Account = Overview["hidden"][number];
type Anomaly = Overview["anomalies"][number];
type SearchResult = Overview["accounts"][number];
const metrics = ["total", "today", "streak"] as const;
const tabs = [...metrics, "exam", "anomalies", "hidden", "accounts"] as const;
const route = "/admin/leaderboard";

export function LeaderboardTabs({ data, search }: { data: Overview; search: string }) {
  const t = useTranslations("admin.leaderboard");
  const format = useFormatter();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<"error" | "saved" | null>(null);
  const number = (value: number) => format.number(value);

  function changeVisibility(userId: string, hidden: boolean) {
    setFeedback(null);
    startTransition(async () => {
      try {
        const response = await fetch("/api/admin/leaderboard/visibility", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, hidden }),
        });
        if (!response.ok) throw new Error();
        setFeedback("saved");
        startTransition(() => router.refresh());
      } catch {
        setFeedback("error");
      }
    });
  }

  const button = (id: string, name: string, hidden = false) => (
    <Button type="button" size="sm" variant="outline" disabled={pending}
      aria-label={t(hidden ? "unhideUser" : "hideUser", { name })} onClick={() => changeVisibility(id, !hidden)}>
      {t(hidden ? "unhide" : "hide")}
    </Button>
  );
  const scoreColumns = (metric: (typeof metrics)[number]): ColumnDef<Score>[] => [
    { id: "rank", header: t("rank"), cell: ({ row }) => number(row.original.rank) },
    { accessorKey: "name", header: t("name") },
    { id: "value", header: t(`tabs.${metric}`), cell: ({ row }) => number(row.original.value) },
    { id: "lessons", header: t("lessonsPassed"), cell: ({ row }) => number(row.original.lessonsPassed) },
    { id: "visibility", header: t("visibility"), cell: ({ row }) => button(row.original.userId, row.original.name) },
  ];
  const examColumns: ColumnDef<Exam>[] = [
    { id: "rank", header: t("rank"), cell: ({ row }) => number(row.original.rank) },
    { accessorKey: "name", header: t("name") },
    { id: "level", header: t("level"), cell: ({ row }) => t("examLevel", { standard: row.original.standard, level: number(row.original.level) }) },
    { id: "score", header: t("score"), cell: ({ row }) => t("examScore", { correct: number(row.original.correct), total: number(row.original.total) }) },
    { id: "submitted", header: t("submitted"), cell: ({ row }) => format.dateTime(new Date(row.original.submittedAt), { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) },
    { id: "visibility", header: t("visibility"), cell: ({ row }) => button(row.original.userId, row.original.name) },
  ];
  function accountColumns<Row extends Account>(): ColumnDef<Row>[] {
    return [
      { id: "name", header: t("name"), cell: ({ row }) => (
        <div>{row.original.name}<code className="block text-xs text-muted-foreground">{row.original.id}</code></div>
      ) },
      { id: "consent", header: t("consent"), cell: ({ row }) => t(row.original.showOnLeaderboard ? "yes" : "no") },
    ];
  }
  function visibilityColumn<Row extends Account>(): ColumnDef<Row> {
    return { id: "visibility", header: t("visibility"), cell: ({ row }) => button(row.original.id, row.original.name, row.original.leaderboardHidden) };
  }
  const anomalyColumns: ColumnDef<Anomaly>[] = [
    ...accountColumns<Anomaly>(),
    { id: "flags", header: t("signals"), cell: ({ row }) => (
      <ul className="space-y-1">{row.original.flags.map((flag) => <li key={flag}><Badge variant="secondary">{t(`flags.${flag}`)}</Badge></li>)}</ul>
    ) },
    { id: "xp", header: t("tabs.total"), cell: ({ row }) => number(row.original.xp) },
    { id: "today", header: t("tabs.today"), cell: ({ row }) => number(row.original.xpToday) },
    { id: "passed", header: t("lessonsPassed"), cell: ({ row }) => number(row.original.lessonsPassed) },
    { id: "streak", header: t("streakHistory"),
      cell: ({ row }) => t("streakValues", { current: number(row.original.streakCurrent), longest: number(row.original.streakLongest) }) },
    visibilityColumn<Anomaly>(),
  ];
  const hiddenColumns = [...accountColumns<Account>(), visibilityColumn<Account>()];
  const searchColumns: ColumnDef<SearchResult>[] = [
    ...accountColumns<SearchResult>(),
    { accessorKey: "email", header: t("email") },
    visibilityColumn<SearchResult>(),
  ];

  return (
    <Tabs key={search} defaultValue={search ? "accounts" : "total"} className="min-w-0 gap-4">
      <TabsList aria-label={t("choose")} className="max-w-full flex-wrap justify-start group-data-[orientation=horizontal]/tabs:h-auto">
        {tabs.map((tab) => <TabsTrigger key={tab} value={tab} className="h-auto flex-none">{t(`tabs.${tab}`)}</TabsTrigger>)}
      </TabsList>
      {feedback && <p role={feedback === "error" ? "alert" : "status"} className="text-sm">{t(feedback)}</p>}
      {metrics.map((metric) => (
        <TabsContent key={metric} value={metric}>
          <DataTable columns={scoreColumns(metric)} data={data.boards[metric]} empty={t("empty")} label={t(`tabs.${metric}`)} getRowId={(row) => row.userId} />
        </TabsContent>
      ))}
      <TabsContent value="exam" className="space-y-4">
        <section className="space-y-2">
          <h2 className="font-semibold">{t("examPublic")}</h2>
          <DataTable columns={examColumns} data={data.podium.state === "ok" ? data.podium.rows : []}
            empty={t(data.podium.state === "unavailable" ? "examUnavailable" : "empty")} label={t("examPublic")} getRowId={(row) => row.userId} />
        </section>
        {data.exam.state === "ok" && <section className="space-y-2">
          <h2 className="font-semibold">{t("examCohort", { count: number(data.exam.rows.length) })}</h2>
          <DataTable columns={examColumns} data={data.exam.rows} empty={t("empty")} label={t("examFull")} getRowId={(row) => row.userId} />
        </section>}
        {data.exam.state === "unavailable" && <p className="text-sm text-muted-foreground">{t("examUnavailable")}</p>}
      </TabsContent>
      <TabsContent value="anomalies" className="space-y-2">
        <p className="text-sm text-muted-foreground">{t("diagnosticDescription")}</p>
        <DataTable columns={anomalyColumns} data={data.anomalies} empty={t("noAnomalies")} label={t("tabs.anomalies")} getRowId={(row) => row.id} />
      </TabsContent>
      <TabsContent value="hidden">
        <DataTable columns={hiddenColumns} data={data.hidden} empty={t("noneHidden")} label={t("tabs.hidden")} getRowId={(row) => row.id} />
      </TabsContent>
      <TabsContent value="accounts" className="space-y-4">
        <form action={route} className="space-y-2 rounded-lg border bg-card p-4">
          <label htmlFor="leaderboard-user-search" className="text-sm font-medium">{t("searchLabel")}</label>
          <div className="flex max-w-xl flex-wrap gap-2 sm:flex-nowrap">
            <Input id="leaderboard-user-search" name="q" defaultValue={search} required maxLength={128} />
            <Button type="submit">{t("search")}</Button>
          </div>
          <p className="text-sm text-muted-foreground">{t("searchHelp")}</p>
        </form>
        {search && <DataTable columns={searchColumns} data={data.accounts} empty={t("noAccounts")} label={t("tabs.accounts")} getRowId={(row) => row.id} />}
      </TabsContent>
    </Tabs>
  );
}
