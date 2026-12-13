"use client";

import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { useLocale, useTranslations } from "next-intl";
import type { listAdminWords } from "@/server/admin-dictionary-read";
import { normalizeWordPos, posTranslationKey } from "@/lib/pos";
import { DataTable } from "@/components/admin/data-table";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";

type Row = Awaited<ReturnType<typeof listAdminWords>>["rows"][number];

export function WordTable({ rows }: { rows: Row[] }) {
  const t = useTranslations("admin.dictionary");
  const pos = useTranslations("dictionary.pos");
  const locale = useLocale();
  const columns: ColumnDef<Row>[] = [
    { accessorKey: "simplified", header: t("hanzi"), cell: ({ row: { original: w } }) => (
      <div className="flex flex-col items-start gap-0.5">
        <span lang="zh" className="text-base font-medium">{w.simplified}{w.traditional !== w.simplified && ` · ${w.traditional}`}</span>
        <code className="text-xs text-muted-foreground">{w.id}</code>
      </div>
    ) },
    { accessorKey: "pinyinMarks", header: t("pinyin") },
    { id: "meaning", header: t("meaning"), cell: ({ row: { original: w } }) => {
      const vi = [...new Set([...w.meaningVi, ...w.senses.flatMap((s) => s.meaningVi ?? [])])];
      const en = [...new Set([...w.meaningEn, ...w.senses.flatMap((s) => s.meaningEn ?? [])])];
      const zh = w.senses.flatMap((s) => s.definitionZh ?? []);
      const text = (locale === "vi" ? [vi, en, zh] : locale === "zh" ? [zh, en, vi] : [en, vi, zh])
        .find((items) => items.length)?.slice(0, 2).join("; ");
      return <p className="line-clamp-2 w-52 whitespace-normal">{text || t("none")}</p>;
    } },
    { id: "hsk", header: t("hsk"), cell: ({ row: { original: w } }) => (
      w.hskTerms.length ? <div className="flex flex-wrap gap-1">{w.hskTerms.map(({ level }) => (
        <Badge key={level} variant="secondary">{t("band", { level: level === 7 ? "7–9" : String(level) })}</Badge>
      ))}</div> : t("none")
    ) },
    { accessorKey: "pos", header: t("pos"), cell: ({ row: { original: w } }) => (
      <span className="block w-32 whitespace-normal">{[...new Set(w.pos.map(normalizeWordPos))].map((value) => {
        const key = posTranslationKey(value);
        return key && pos.has(key) ? pos(key) : value;
      }).join(", ") || t("none")}</span>
    ) },
    { id: "edit", header: t("actions"), cell: ({ row: { original: w } }) => (
      <Button asChild size="sm" variant="outline">
        <Link href={`/admin/dictionary/${encodeURIComponent(w.id)}`} aria-label={t("editWord", { word: w.simplified })}>{t("edit")}</Link>
      </Button>
    ) },
  ];
  return <DataTable columns={columns} data={rows} label={t("table")} empty={t("empty")} getRowId={(w) => w.id} />;
}
