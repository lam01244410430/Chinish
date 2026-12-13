"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useFormatter, useTranslations } from "next-intl";
import type { listAdminAudit } from "@/server/admin-audit";
import { DataTable } from "./data-table";
import { Badge } from "./ui/badge";

type Row = Awaited<ReturnType<typeof listAdminAudit>>["rows"][number];
const actionLabels = {
  "community.moderate": "moderationAction",
  "exams.official.enable": "examPaperEnabled",
  "exams.official.disable": "examPaperDisabled",
  "exams.official.upload.prepare": "examAssetPrepared",
  "exams.official.upload.intent": "examAssetPublishAttempt",
  "exams.official.upload": "examAssetUploaded",
  "exams.official.repair": "examPaperRepaired",
  "learning.lesson.update": "lessonAction",
  "users.role": "accountRole",
  "users.status": "accountStatus",
  "users.signout": "accountSignout",
  "leaderboard.user.hide": "leaderboard.user.hide",
  "leaderboard.user.unhide": "leaderboard.user.unhide",
} as const;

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
        const action = row.original.action;
        return (
          <span className="inline-flex flex-wrap gap-2">
            <Badge variant="secondary">{Object.hasOwn(actionLabels, action) ? t(actionLabels[action as keyof typeof actionLabels]) : action}</Badge>
            {row.original.moderationDecision && <Badge variant="outline">{tDecision(row.original.moderationDecision)}</Badge>}
          </span>
        );
      },
    },
    {
      id: "target", header: t("target"),
      cell: ({ row }) => (
        <span className="inline-flex gap-2">
          <span>{row.original.targetType === "contribution" ? t("contribution")
            : row.original.targetType === "official_paper" ? t("examPaper")
            : row.original.targetType === "lesson" ? t("lesson")
              : row.original.targetType === "user" ? t("user") : row.original.targetType}</span>
          <code className="text-muted-foreground">{row.original.targetId}</code>
        </span>
      ),
    },
  ];
  return <DataTable columns={columns} data={rows} label={t("table")} empty={t("empty")} getRowId={(row) => row.id} />;
}
