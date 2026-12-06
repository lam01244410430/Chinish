"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { moderateContributionAction } from "@/app/moderation/contributions/actions";
import type { ModerationDecision, PublicContribution } from "@/server/contributions";
import { TonePinyin } from "@/components/tone-pinyin";

export type QueueItem = PublicContribution & {
  status: "PENDING" | "APPROVED";
  word: { id: string; simplified: string; traditional: string; pinyinMarks: string };
  parent: { body: string; kind: string } | null;
};

const KIND_LABEL: Record<string, { vi: string; en: string; zh: string }> = {
  COMMENT: { vi: "Bình luận", en: "Comment", zh: "评论" },
  MEANING: { vi: "Nghĩa", en: "Meaning", zh: "释义" },
  EXAMPLE: { vi: "Ví dụ", en: "Example", zh: "例句" },
};

export function ModerationQueue({ items, decisions }: {
  items: QueueItem[];
  decisions: { approve: string; reject: string; hide: string; conflict: string; forbidden: string };
}) {
  const locale = useLocale();
  const t = useTranslations("moderation");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, string>>({});

  const decide = (id: string, decision: ModerationDecision) => {
    setError(null);
    startTransition(async () => {
      const result = await moderateContributionAction(id, decision);
      if (result.ok) setDone((d) => ({ ...d, [id]: result.status }));
      else setError(result.error === "conflict" ? decisions.conflict : result.error === "forbidden" ? decisions.forbidden : result.error);
    });
  };

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-brand-soft p-3 text-sm font-semibold text-brand-dark">{error}</p>}
      {items.map((item) => {
        const decided = done[item.id];
        const kind = KIND_LABEL[item.kind]?.[locale as "vi" | "en" | "zh"] ?? item.kind;
        return (
          <article key={item.id} className="card space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-full bg-brand-soft px-2 py-1 text-xs font-semibold text-brand-dark">{kind}</span>
              <Link href={`/dictionary/${item.word.id}`} className="hanzi min-h-11 min-w-11 text-xl font-medium text-brand-dark underline underline-offset-4">{item.word.simplified}</Link>
              <span className="text-sm text-muted"><TonePinyin text={item.word.pinyinMarks} /></span>
              <span className="ml-auto text-xs text-muted">{new Date(item.createdAt).toLocaleString(locale === "zh" ? "zh-CN" : locale === "en" ? "en-US" : "vi-VN")}</span>
            </div>
            {item.parent && <p className="wrap-anywhere rounded-lg bg-paper p-3 text-sm"><strong>{t("replyingTo")}</strong> {item.parent.body}</p>}
            <p className="wrap-anywhere max-w-[75ch] whitespace-pre-wrap">{item.body}</p>
            {item.language && <p className="text-sm text-muted">{item.language === "vi" ? "Tiếng Việt" : "English"}</p>}
            {item.pinyin && <p className="text-sm"><TonePinyin text={item.pinyin} /></p>}
            {item.translationVi && <p className="text-sm" lang="vi">{item.translationVi}</p>}
            {item.translationEn && <p className="text-sm text-muted" lang="en">{item.translationEn}</p>}
            {item.sourceNote && <p className="wrap-anywhere text-xs text-muted">{item.sourceNote}</p>}
            {decided
              ? <p role="status" className="text-sm font-semibold text-jade-dark">{decided}</p>
              : <div className="flex flex-wrap gap-2">
                {item.status === "PENDING" && <>
                  <button type="button" className="btn btn-primary min-h-11" disabled={pending} onClick={() => decide(item.id, "APPROVED")}>{decisions.approve}</button>
                  <button type="button" className="btn btn-ghost min-h-11" disabled={pending} onClick={() => decide(item.id, "REJECTED")}>{decisions.reject}</button>
                </>}
                {item.status === "APPROVED" && <button type="button" className="btn btn-ghost min-h-11" disabled={pending} onClick={() => decide(item.id, "HIDDEN")}>{decisions.hide}</button>}
              </div>}
          </article>
        );
      })}
    </div>
  );
}
