"use client";

import Link from "next/link";
import { BookOpen, History, Layers3 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dictionaryHskBands, suggestedLookups } from "@/lib/dictionary-discovery";
import { isHanLookupLabel, useStoredDictionaryLookups } from "@/lib/dictionary-history";
import { wordHref } from "@/lib/word-url";

export function DictionaryDiscovery() {
  const t = useTranslations("dictionaryHome.discovery");
  const search = useTranslations("dictionarySearch");
  const items = useStoredDictionaryLookups();
  const recent = items.filter(({ hanzi }) => isHanLookupLabel(hanzi)).slice(0, 4);
  return (
    <div className="grid min-w-0 gap-4 md:grid-cols-2" data-testid="dictionary-discovery">
      <Card>
        <CardHeader>
          <BookOpen className="mb-2 size-5 text-brand-dark" aria-hidden />
          <CardTitle>{t("suggested")}</CardTitle>
          <CardDescription>{t("suggestedDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {suggestedLookups.map((hanzi) => (
            <Button key={hanzi} asChild variant="secondary">
              <Link href={wordHref(hanzi)} lang="zh-Hans" className="font-hanzi text-ds-body">{hanzi}</Link>
            </Button>
          ))}
        </CardContent>
      </Card>
      <Card data-testid="dictionary-recent-lookups">
        <CardHeader>
          <History className="mb-2 size-5 text-brand-dark" aria-hidden />
          <CardTitle>{t("recent")}</CardTitle>
          <CardDescription>{t(recent.length ? "recentDescription" : "recentEmpty")}</CardDescription>
        </CardHeader>
        {recent.length > 0 && (
          <CardContent className="flex flex-wrap gap-2">
            {recent.map(({ wordId, hanzi }) => (
              <Button key={wordId ?? hanzi} asChild variant="secondary">
                <Link href={wordId ? `/dictionary/${wordId}` : wordHref(hanzi)} lang="zh-Hans" className="font-hanzi text-ds-body wrap-anywhere">{hanzi}</Link>
              </Button>
            ))}
          </CardContent>
        )}
      </Card>
      <Card className="md:col-span-2">
        <CardHeader>
          <Layers3 className="mb-2 size-5 text-brand-dark" aria-hidden />
          <CardTitle>{t("hsk")}</CardTitle>
          <CardDescription>{t("hskDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {dictionaryHskBands.map((level) => (
            <Button key={level} asChild variant="outline">
              <Link href={`/dictionary?mode=results&level=${level}`}>{search("hskBand", { level: level === 7 ? "7-9" : String(level) })}</Link>
            </Button>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
