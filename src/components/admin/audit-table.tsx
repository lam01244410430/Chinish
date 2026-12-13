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
        const { action, moderationDecision } = row.original;
        const key = `dictionaryActions.${action.replaceAll(".", "_")}`;
        const label = Object.hasOwn(actionLabels, action) ? t(actionLabels[action as keyof typeof actionLabels])
          : t.has(key) ? t(key) : action;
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
          : targetType === "official_paper" ? t("examPaper")
            : targetType === "lesson" ? t("lesson")
              : targetType === "user" ? t("user") : t.has(key) ? t(key) : targetType;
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
