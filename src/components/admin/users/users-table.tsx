"use client";

import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { useFormatter, useTranslations } from "next-intl";
import type { listAdminUsers } from "@/server/admin-users";
import { DataTable } from "@/components/admin/data-table";
import { Badge } from "@/components/admin/ui/badge";

type Row = Awaited<ReturnType<typeof listAdminUsers>>["rows"][number];

export function UsersTable({ rows }: { rows: Row[] }) {
  const t = useTranslations("admin.users");
  const f = useFormatter();
  const columns: ColumnDef<Row>[] = [
    { id: "name", header: t("name"), cell: ({ row: { original: user } }) => (
      <Link className="font-medium text-primary underline-offset-4 hover:underline" href={`/admin/users/${user.id}`}>
        {user.name || user.email}
      </Link>
    ) },
    { accessorKey: "email", header: t("email") },
    { id: "role", header: t("role"), cell: ({ row: { original: user } }) => <Badge variant="secondary">{t(`roles.${user.role}`)}</Badge> },
    { id: "effectiveRole", header: t("effectiveRole"), cell: ({ row: { original: user } }) =>
      user.status === "ACTIVE" ? t(`roles.${user.effectiveRole}`) : t("noAccess") },
    { id: "status", header: t("status"), cell: ({ row: { original: user } }) => (
      <Badge variant={user.status === "ACTIVE" ? "outline" : "destructive"}>{t(`states.${user.status}`)}</Badge>
    ) },
    { id: "createdAt", header: t("joined"), cell: ({ row: { original: user } }) =>
      f.dateTime(new Date(user.createdAt), { dateStyle: "medium", timeZone: "UTC" }) },
  ];
  return <DataTable columns={columns} data={rows} empty={t("empty")} label={t("table")} getRowId={(row) => row.id} />;
}
