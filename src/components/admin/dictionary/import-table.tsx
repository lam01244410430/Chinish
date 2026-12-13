"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useFormatter, useTranslations } from "next-intl";
import type { listAdminImports } from "@/server/admin-dictionary-read";
import { DataTable } from "@/components/admin/data-table";

type Row = Awaited<ReturnType<typeof listAdminImports>>["rows"][number];
const statKeys = ["words", "wordsWithVi", "wordSenses", "examples", "wordRelations"] as const;

export function ImportTable({ rows }: { rows: Row[] }) {
  const t = useTranslations("admin.imports");
  const format = useFormatter();
  const date = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  const columns: ColumnDef<Row>[] = [
    { accessorKey: "finishedAt", header: t("finished"), cell: ({ row: { original: run } }) => (
      <div className="space-y-1">
        <div>{date(run.finishedAt)}</div>
        <div className="text-xs text-muted-foreground">{t("started", { date: date(run.startedAt) })}</div>
      </div>
    ) },
    { id: "source", header: t("sourceVersions"), cell: ({ row: { original: run } }) => (
      <dl className="grid gap-1 text-xs">
        <div><dt className="inline text-muted-foreground">{t("hskSource")}: </dt><dd className="inline"><code>{run.hskCommit}</code></dd></div>
        <div><dt className="inline text-muted-foreground">{t("cedictSource")}: </dt><dd className="inline">{run.cedictDate}</dd></div>
      </dl>
    ) },
    { id: "stats", header: t("stats"), cell: ({ row: { original: run } }) => {
      const stats = run.counts && typeof run.counts === "object" && !Array.isArray(run.counts) ? run.counts : {};
      const values = statKeys.flatMap((key) => typeof stats[key] === "number" ? [{ key, value: stats[key] }] : []);
      return values.length ? <dl className="grid w-44 gap-1 text-xs">
        {values.map(({ key, value }) => <div key={key} className="flex justify-between gap-3">
          <dt className="text-muted-foreground">{t(`historical.${key}`)}</dt><dd>{format.number(value)}</dd>
        </div>)}
      </dl> : t("unavailable");
    } },
    { id: "discrepancies", header: t("discrepancies"), cell: ({ row: { original: run } }) => (
      run.discrepancies === null ? t("unavailable") : run.discrepancies.length === 0 ? format.number(0) : (
        <details className="w-64 whitespace-normal">
          <summary className="cursor-pointer text-primary">{t("viewDiscrepancies", { count: run.discrepancies.length })}</summary>
          <ul className="mt-2 max-h-48 list-disc space-y-1 overflow-auto break-words pl-4 text-xs">{run.discrepancies.map((item, index) => (
            <li key={index}>{item}</li>
          ))}</ul>
        </details>
      )
    ) },
  ];
  return <DataTable columns={columns} data={rows} label={t("history")} empty={t("empty")} getRowId={(run) => run.id} />;
}
