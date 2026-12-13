"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable } from "@/components/admin/data-table";
import { Badge } from "@/components/admin/ui/badge";
import type { getAndroidReleaseOverview } from "@/server/admin-android";

type Release = Awaited<ReturnType<typeof getAndroidReleaseOverview>>["github"]["releases"][number];

export function ReleaseTable({ releases, unavailable }: { releases: Release[]; unavailable: boolean }) {
  const t = useTranslations("admin.android");
  const format = useFormatter();
  const columns: ColumnDef<Release>[] = [
    {
      id: "release", header: t("release"),
      cell: ({ row: { original: release } }) => (
        <div className="flex items-center gap-2">
          <a className="font-medium text-primary underline-offset-4 hover:underline" href={release.url}>{release.tag}</a>
          {release.prerelease && <Badge variant="outline">{t("prerelease")}</Badge>}
        </div>
      ),
    },
    {
      id: "published", header: t("published"),
      cell: ({ row }) => row.original.publishedAt
        ? format.dateTime(new Date(row.original.publishedAt), { dateStyle: "medium", timeZone: "UTC" }) : t("notAvailable"),
    },
    {
      id: "apk", header: t("apk"),
      cell: ({ row }) => row.original.apks.length ? (
        <ul className="space-y-1">
          {row.original.apks.map(({ name, size, url }) => (
            <li key={url}>
              <a className="text-primary underline-offset-4 hover:underline" href={url}>{name}</a>
              {" · "}<span className="text-muted-foreground">{format.number(size, { style: "unit", unit: "byte" })}</span>
            </li>
          ))}
        </ul>
      ) : t("noApk"),
    },
    {
      id: "update", header: t("update"),
      cell: ({ row }) => {
        const update = row.original.update;
        if (update.state !== "available") return t(update.state === "missing" ? "updateMissing" : "updateUnavailable");
        const { checks, valid, versionCode, versionName, sha256 } = update.validation;
        return (
          <div className="space-y-1">
            <Badge variant="outline">{t(!valid ? "invalid" : checks.digest === null ? "digestUnverified" : "passed")}</Badge>
            {versionCode && versionName && <div>{t("version", { versionName, versionCode: format.number(versionCode) })}</div>}
            {sha256 && <code className="block max-w-64 whitespace-normal break-all text-xs">{sha256}</code>}
          </div>
        );
      },
    },
  ];
  return <DataTable columns={columns} data={releases} empty={t(unavailable ? "githubUnavailable" : "emptyReleases")} label={t("releases")} getRowId={(row) => row.tag} />;
}
