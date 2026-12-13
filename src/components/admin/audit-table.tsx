"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useFormatter, useTranslations } from "next-intl";
import type { listAdminAudit } from "@/server/admin-audit";
import { DataTable } from "./data-table";
import { Badge } from "./ui/badge";

type Row = Awaited<ReturnType<typeof listAdminAudit>>["rows"][number];

export function AuditTable({ rows }: { rows: Row[] }) {
  const t = useTranslations("admin.audit");
  const tDecision = useTranslations("moderation.decisions");
  const format = useFormatter();
  const columns: ColumnDef<Row>[] = [
    {
      accessorKey: "createdAt", header: t("timestamp"),
      cell: ({ row }) => format.dateTime(new Date(row.original.createdAt), { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }),
    },
    {
      id: "actor", header: t("actor"),
      cell: ({ row }) => row.original.actor?.name || row.original.actor?.email || t("unknownActor"),
    },
    {
      accessorKey: "action", header: t("action"),
      cell: ({ row }) => {
        const { action, moderationDecision } = row.original;
        const key = `dictionaryActions.${action.replaceAll(".", "_")}`;
        const label = action === "community.moderate" ? t("moderationAction")
          : action === "learning.lesson.update" ? t("lessonAction") : t.has(key) ? t(key) : action;
        return (
          <span className="inline-flex flex-wrap gap-2">
            <Badge variant="secondary">{label}</Badge>
            {moderationDecision && <Badge variant="outline">{tDecision(moderationDecision)}</Badge>}
          </span>
        );
      },
    },
    {
      id: "target", header: t("target"),
      cell: ({ row }) => {
        const { targetType, targetId } = row.original;
        const key = `dictionaryTargets.${targetType}`;
        const label = targetType === "contribution" ? t("contribution")
          : targetType === "lesson" ? t("lesson") : t.has(key) ? t(key) : targetType;
        return (
          <span className="inline-flex gap-2">
            <span>{label}</span>
            <code className="text-muted-foreground">{targetId}</code>
          </span>
        );
      },
    },
  ];
  return <DataTable columns={columns} data={rows} label={t("table")} empty={t("empty")} getRowId={(row) => row.id} />;
}
