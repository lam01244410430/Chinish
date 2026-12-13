"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/admin/data-table";
import type { getGameStats } from "@/server/admin-games";

type Row = Awaited<ReturnType<typeof getGameStats>>["exercises"][number];

export function GameUsageTable({ rows }: { rows: Row[] }) {
  const t = useTranslations("admin.games");
  const format = useFormatter();
  const columns: ColumnDef<Row>[] = [
    { accessorKey: "type", header: t("type"), cell: ({ row }) => t(`types.${row.original.type}`) },
    ...(["generated", "answered", "correct"] as const).map((key) => ({
      accessorKey: key, header: t(key),
      cell: ({ row }: { row: { original: Row } }) => format.number(row.original[key]),
    })),
  ];
  return <DataTable columns={columns} data={rows} label={t("usage")} empty={t("empty")} getRowId={(row) => row.type} />;
}
