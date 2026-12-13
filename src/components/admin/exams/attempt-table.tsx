"use client";

import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { useFormatter, useTranslations } from "next-intl";
import type { listGeneratedAttempts } from "@/server/admin-exams";
import { DataTable } from "../data-table";
import { Badge } from "../ui/badge";

type Row = Awaited<ReturnType<typeof listGeneratedAttempts>>["rows"][number];

export function AttemptTable({ rows }: { rows: Row[] }) {
  const t = useTranslations("admin.exams");
  const format = useFormatter();
  const columns: ColumnDef<Row>[] = [
    { accessorKey: "id", header: t("attemptId"), cell: ({ row: { original: r } }) => (
      <Link className="font-medium text-primary underline-offset-4 hover:underline" href={`/admin/exams/attempts/${r.id}`}>{r.id}</Link>
    ) },
    { id: "learner", header: t("learner"), cell: ({ row: { original: r } }) => r.user.name || r.user.email },
    { id: "version", header: t("versionLevel"), cell: ({ row: { original: r } }) => t("paperLevel", { standard: r.standard, level: r.level }) },
    { accessorKey: "startedAt", header: t("startedAt"), cell: ({ row: { original: r } }) => format.dateTime(new Date(r.startedAt), { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) },
    { id: "status", header: t("status"), cell: ({ row: { original: r } }) => <Badge variant="secondary">{t(r.submittedAt ? "submitted" : "notSubmitted")}</Badge> },
    { id: "score", header: t("score"), cell: ({ row: { original: r } }) => r.score ? t("fraction", r.score) : t("notAvailable") },
  ];
  return <DataTable columns={columns} data={rows} label={t("attempts")} empty={t("noAttempts")} getRowId={(r) => r.id} />;
}
