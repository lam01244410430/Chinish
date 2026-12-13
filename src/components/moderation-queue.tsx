"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { moderateContributionAction } from "@/app/(management)/admin/community/actions";
import type { ModerationDecision, PublicContribution } from "@/server/contributions";
import { TonePinyin } from "@/components/tone-pinyin";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card } from "@/components/admin/ui/card";

export type QueueItem = PublicContribution & {
  status: "PENDING" | "APPROVED";
  word: { id: string; simplified: string; traditional: string; pinyinMarks: string };
  parent: { body: string; kind: string } | null;
};

export function ModerationQueue({ items, decisions }: {
  items: QueueItem[];
  decisions: { approve: string; reject: string; hide: string; conflict: string; forbidden: string };
}) {
  const format = useFormatter();
  const t = useTranslations("moderation");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, ModerationDecision>>({});

  const decide = (id: string, decision: ModerationDecision) => {
    setError(null);
    startTransition(async () => {
      const result = await moderateContributionAction(id, decision);
      if (result.ok) setDone((d) => ({ ...d, [id]: decision }));
      else setError(result.error === "conflict" ? decisions.conflict : result.error === "forbidden" || result.error === "unauthorized" ? decisions.forbidden : t("error"));
    });
  };

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-accent p-3 text-sm font-semibold text-accent-foreground">{error}</p>}
      {items.map((item) => {
        const decided = done[item.id];
        const kind = t(`kinds.${item.kind}`);
        return (
          <article key={item.id}><Card className="block space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <Badge variant="secondary">{kind}</Badge>
              <Link href={`/dictionary/${item.word.id}`} className="hanzi min-h-11 min-w-11 text-xl font-medium text-primary underline underline-offset-4">{item.word.simplified}</Link>
              <span className="text-sm text-muted-foreground"><TonePinyin text={item.word.pinyinMarks} /></span>
              <span className="ml-auto text-xs text-muted-foreground">{format.dateTime(new Date(item.createdAt), { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })}</span>
            </div>
            {item.parent && <p className="wrap-anywhere rounded-lg bg-admin-muted p-3 text-sm"><strong>{t("replyingTo")}</strong> {item.parent.body}</p>}
            <p className="wrap-anywhere max-w-[75ch] whitespace-pre-wrap">{item.body}</p>
            {item.language && <p className="text-sm text-muted-foreground">{t(item.language === "vi" ? "vietnamese" : "english")}</p>}
            {item.pinyin && <p className="text-sm"><TonePinyin text={item.pinyin} /></p>}
            {item.translationVi && <p className="text-sm" lang="vi">{item.translationVi}</p>}
            {item.translationEn && <p className="text-sm text-muted-foreground" lang="en">{item.translationEn}</p>}
            {item.sourceNote && <p className="wrap-anywhere text-xs text-muted-foreground">{item.sourceNote}</p>}
            {decided
              ? <p role="status" className="text-sm font-semibold text-admin-chart">{t(`decisions.${decided}`)}</p>
              : <div className="flex flex-wrap gap-2">
                {item.status === "PENDING" && <>
                  <Button className="min-h-11" disabled={pending} onClick={() => decide(item.id, "APPROVED")}>{decisions.approve}</Button>
                  <Button className="min-h-11" variant="outline" disabled={pending} onClick={() => decide(item.id, "REJECTED")}>{decisions.reject}</Button>
                </>}
                {item.status === "APPROVED" && <Button className="min-h-11" variant="outline" disabled={pending} onClick={() => decide(item.id, "HIDDEN")}>{decisions.hide}</Button>}
              </div>}
          </Card></article>
        );
      })}
    </div>
  );
}
