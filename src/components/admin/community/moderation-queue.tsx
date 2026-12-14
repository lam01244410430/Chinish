"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { moderateContributionsAction } from "@/app/(management)/admin/community/actions";
import { queueDecisions, type QueueStatus } from "@/lib/admin-community";
import type { listModerationQueue } from "@/server/contributions";
import { wordHref } from "@/lib/word-url";
import { TonePinyin } from "@/components/tone-pinyin";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card } from "@/components/admin/ui/card";
import { Checkbox } from "@/components/admin/ui/checkbox";

type Item = Awaited<ReturnType<typeof listModerationQueue>>["items"][number];

export function ModerationQueue({ items, status }: { items: Item[]; status: QueueStatus }) {
  const f = useFormatter();
  const t = useTranslations();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const visibleSelected = items.filter(({ id }) => selected.includes(id));
  const selectedCount = visibleSelected.length;
  const selectedRootIds = new Set(visibleSelected.filter((item) => item.parentId === null).map(({ id }) => id));
  const approvable = visibleSelected.filter((item) => !item.approvalBlocked
    || (status === "HIDDEN" && !!item.parentId && selectedRootIds.has(item.parentId)));
  const skippedCount = selectedCount - approvable.length;
  const decisions = queueDecisions[status] as readonly QueueStatus[];
  const label = (decision: QueueStatus) => {
    if (status === "HIDDEN") return t("admin.community.restore");
    if (decision === "PENDING") return t("admin.community.reopen");
    return t(decision === "APPROVED" ? "moderation.approve" : decision === "REJECTED" ? "moderation.reject" : "moderation.hide");
  };
  const date = (iso: string) => f.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

  function decide(ids: string[], decision: QueueStatus) {
    setError(null);
    setAnnouncement("");
    startTransition(async () => {
      const result = await moderateContributionsAction(ids, status, decision);
      if (result.ok) {
        setSelected((current) => current.filter((id) => !ids.includes(id)));
        setAnnouncement(t("admin.community.updated", { count: ids.length }));
      } else {
        setError(result.error === "conflict" ? t("moderation.conflict")
          : result.error === "forbidden" || result.error === "unauthorized" ? t("moderation.forbidden") : t("moderation.error"));
      }
    });
  }

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-lg border p-3 text-sm font-semibold text-destructive">{error}</p>}
      <p role="status" className="sr-only">{announcement}</p>
      {items.length === 0 ? <p className="rounded-lg border bg-card p-5 text-sm text-muted-foreground">{t("moderation.emptyQueue")}</p> : <>
        <Card className="flex flex-col gap-3 p-3 sm:flex-row sm:flex-wrap sm:items-center">
          <label className="flex min-h-9 items-center gap-2 text-sm font-medium">
            <Checkbox checked={selectedCount === items.length ? true : selectedCount > 0 ? "indeterminate" : false}
              disabled={pending} onCheckedChange={(checked) => setSelected(checked === true ? items.map(({ id }) => id) : [])} />
            {t("admin.community.selectPage")}
          </label>
          <span className="text-sm text-muted-foreground">{t("admin.community.selected", { count: selectedCount })}</span>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            {decisions.map((decision) => {
              const targets = decision === "APPROVED" ? approvable : visibleSelected;
              return <Button key={decision} type="button" variant="outline" disabled={pending || targets.length === 0}
                onClick={() => decide(targets.map(({ id }) => id), decision)}>{t("admin.community.bulk", { action: label(decision) })}</Button>;
            })}
          </div>
          {skippedCount > 0 && <p className="basis-full text-sm text-muted-foreground">{t(status === "HIDDEN" ? "admin.community.restoreSkipped" : "admin.community.approvalSkipped", { count: skippedCount })}</p>}
        </Card>
        {items.map((item) => (
          <article key={item.id}><Card className="block space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <Checkbox aria-label={t("admin.community.selectItem", { content: item.body.slice(0, 80) })}
                checked={selected.includes(item.id)} disabled={pending}
                onCheckedChange={(checked) => setSelected((current) => checked === true ? [...current, item.id] : current.filter((id) => id !== item.id))} />
              <Badge variant="secondary">{t(`moderation.kinds.${item.kind}`)}</Badge>
              <Link href={wordHref(item.word.simplified, item.word.pinyinNumbered, item.word.traditional)} className="hanzi text-xl font-medium text-primary underline underline-offset-4">{item.word.simplified}</Link>
              <span className="text-sm text-muted-foreground"><TonePinyin text={item.word.pinyinMarks} /></span>
              <span className="text-xs text-muted-foreground sm:ml-auto">{date(item.createdAt)}</span>
            </div>
            <p className="wrap-anywhere text-sm text-muted-foreground">{t("admin.community.by", { name: item.author })}</p>
            {item.parent && <p className="wrap-anywhere rounded-lg bg-admin-muted p-3 text-sm"><strong>{t("moderation.replyingTo")}</strong> {item.parent}</p>}
            {item.approvalBlocked && <p className="text-sm text-muted-foreground">{t(status === "HIDDEN" ? "admin.community.restoreBlocked" : "admin.community.approvalBlocked")}</p>}
            <p className="wrap-anywhere max-w-[75ch] whitespace-pre-wrap">{item.body}</p>
            {item.language && <p className="text-sm text-muted-foreground">{t(item.language === "vi" ? "moderation.vietnamese" : "moderation.english")}</p>}
            {item.pinyin && <p className="wrap-anywhere text-sm"><TonePinyin text={item.pinyin} /></p>}
            {item.translationVi && <p className="wrap-anywhere text-sm" lang="vi">{item.translationVi}</p>}
            {item.translationEn && <p className="wrap-anywhere text-sm text-muted-foreground" lang="en">{item.translationEn}</p>}
            {item.sourceNote && <p className="wrap-anywhere text-xs text-muted-foreground">{item.sourceNote}</p>}
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline">{t("admin.community.likes", { count: item.likeCount })}</Badge>
              <Badge variant="outline">{t("admin.community.dislikes", { count: item.dislikeCount })}</Badge>
            </div>
            {item.reviewedAt && <p className="wrap-anywhere text-sm text-muted-foreground">{t("admin.community.reviewedBy", {
              name: item.reviewer ?? t("admin.audit.unknownActor"), date: date(item.reviewedAt),
            })}</p>}
            <div className="flex flex-wrap items-center gap-2">
              {decisions.map((decision, index) => <Button key={decision} className="min-h-11" type="button" variant={index === 0 && status === "PENDING" ? "default" : "outline"}
                disabled={pending || (decision === "APPROVED" && item.approvalBlocked)}
                onClick={() => decide([item.id], decision)}>{label(decision)}</Button>)}
              {item.kind === "HANVIET" && (
                <Button asChild variant="outline" className="min-h-11"><Link href={`/admin/dictionary/${item.word.id}`}>{t("admin.community.editHanviet")}</Link></Button>
              )}
              <Button asChild variant="ghost" className="min-h-11 sm:ml-auto"><Link href={`/admin/community/${item.id}`}>{t("admin.community.history")}</Link></Button>
            </div>
          </Card></article>
        ))}
      </>}
    </div>
  );
}
