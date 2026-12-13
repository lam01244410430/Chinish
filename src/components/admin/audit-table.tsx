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
  const actionLabels: Record<string, string> = {
    "community.moderate": t("moderationAction"),
    "learning.lesson.update": t("lessonAction"),
    "leaderboard.user.hide": t("leaderboard.user.hide"),
    "leaderboard.user.unhide": t("leaderboard.user.unhide"),
  };
  const targetLabels: Record<string, string> = {
    contribution: t("contribution"),
    lesson: t("lesson"),
    user: t("user"),
  };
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
      cell: ({ row }) => (
        <span className="inline-flex flex-wrap gap-2">
          <Badge variant="secondary">{actionLabels[row.original.action] ?? row.original.action}</Badge>
          {row.original.moderationDecision && <Badge variant="outline">{tDecision(row.original.moderationDecision)}</Badge>}
        </span>
      ),
    },
    {
      id: "target", header: t("target"),
      cell: ({ row }) => (
        <span className="inline-flex gap-2">
          <span>{targetLabels[row.original.targetType] ?? row.original.targetType}</span>
          <code className="text-muted-foreground">{row.original.targetId}</code>
        </span>
      ),
    },
  ];
  return <DataTable columns={columns} data={rows} label={t("table")} empty={t("empty")} getRowId={(row) => row.id} />;
}
