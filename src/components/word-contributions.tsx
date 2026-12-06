"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, type FormEvent } from "react";
import { api, ClientApiError } from "@/lib/api";
import type { OwnContributionStatus, PublicContribution } from "@/server/contributions";
import { TonePinyin } from "./tone-pinyin";

type Kind = "COMMENT" | "MEANING" | "EXAMPLE";

const KIND_ORDER: Kind[] = ["COMMENT", "MEANING", "EXAMPLE"];

function ContributionItem({ item }: { item: PublicContribution }) {
  const t = useTranslations("contributions");
  const locale = useLocale();
  return (
    <li className="border-b border-line py-4 first:pt-0 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-dark">{t(`kind_${item.kind.toLowerCase()}`)}</span>
        <span className="text-xs text-muted">{t("byline")} · {new Date(item.createdAt).toLocaleDateString(locale === "zh" ? "zh-CN" : locale === "en" ? "en-US" : "vi-VN")}</span>
      </div>
      <p className="wrap-anywhere mt-2 max-w-[75ch] whitespace-pre-wrap">{item.body}</p>
      {item.language && <p className="mt-1 text-sm text-muted">{item.language === "vi" ? "Tiếng Việt" : "English"}</p>}
      {item.pinyin && <p className="mt-1 text-sm"><TonePinyin text={item.pinyin} /></p>}
      {item.translationVi && <p className="mt-1 text-sm" lang="vi">{item.translationVi}</p>}
      {item.translationEn && <p className="mt-1 text-sm text-muted" lang="en">{item.translationEn}</p>}
      {item.sourceNote && <p className="wrap-anywhere mt-2 text-xs text-muted">{item.sourceNote}</p>}
    </li>
  );
}

export function WordContributions({ wordId, initialItems, initialCursor, ownStatuses, signedIn }: {
  wordId: string;
  initialItems: PublicContribution[];
  initialCursor: string | null;
  ownStatuses: OwnContributionStatus[];
  signedIn: boolean;
}) {
  const t = useTranslations("contributions");
  const locale = useLocale();
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [listLocale, setListLocale] = useState(locale);
  const localeRef = useRef(locale);
  const [loadingMore, setLoadingMore] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("COMMENT");
  const [body, setBody] = useState("");
  const [language, setLanguage] = useState<"vi" | "en">("vi");
  const [sourceNote, setSourceNote] = useState("");
  const [pinyin, setPinyin] = useState("");
  const [translationVi, setTranslationVi] = useState("");
  const [translationEn, setTranslationEn] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const composingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  localeRef.current = locale;
  if (listLocale !== locale) {
    setListLocale(locale);
    setItems(initialItems);
    setCursor(initialCursor);
  }

  const loadOlder = async () => {
    if (!cursor || loadingMore) return;
    const requestLocale = locale;
    setLoadingMore(true);
    try {
      const data = await api<{ items: PublicContribution[]; nextCursor: string | null }>(
        `/api/words/${wordId}/contributions?cursor=${encodeURIComponent(cursor)}`,
      );
      if (localeRef.current !== requestLocale) return;
      setItems((prev) => [...prev, ...data.items]);
      setCursor(data.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  };

  const changeKind = (next: Kind) => {
    setKind(next);
    setRequestId(crypto.randomUUID());
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (composingRef.current) return;
    setError(null);
    setSent(false);
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = { requestId, kind, body };
      if (kind === "MEANING") {
        payload.language = language;
        payload.sourceNote = sourceNote;
      }
      if (kind === "EXAMPLE") {
        payload.sourceNote = sourceNote;
        if (pinyin.trim()) payload.pinyin = pinyin;
        if (translationVi.trim()) payload.translationVi = translationVi;
        if (translationEn.trim()) payload.translationEn = translationEn;
      }
      await api(`/api/words/${wordId}/contributions`, { method: "POST", body: payload });
      setSent(true);
      setBody("");
      setSourceNote("");
      setPinyin("");
      setTranslationVi("");
      setTranslationEn("");
      setRequestId(crypto.randomUUID());
      setFormOpen(false);
      router.refresh();
    } catch (err) {
      if (err instanceof ClientApiError) {
        setError(err.status === 429 ? t("quota") : err.status === 409 ? t("conflict") : t("invalid"));
      } else {
        setError(t("invalid"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const statusLabel = (status: OwnContributionStatus["status"]) =>
    status === "PENDING" ? t("status_pending") : status === "APPROVED" ? t("status_approved") : status === "REJECTED" ? t("status_rejected") : t("status_hidden");

  return (
    <section id="contributions" tabIndex={-1} className="card space-y-4 p-4 sm:p-6" aria-label={t("title")}>
      <h2 className="font-bold">{t("title")}</h2>
      <p className="text-sm text-muted">{t("communityNote")}</p>

      {ownStatuses.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-bold">{t("yourSubmissions")}</h3>
          <ul className="space-y-1">
            {ownStatuses.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-dark">{t(`kind_${s.kind.toLowerCase()}`)}</span>
                <span className="text-muted">{new Date(s.createdAt).toLocaleDateString(locale === "zh" ? "zh-CN" : locale === "en" ? "en-US" : "vi-VN")}</span>
                <span className="font-semibold">{statusLabel(s.status)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {items.length === 0
        ? <p className="py-4 text-center text-muted">{t("empty")}</p>
        : <ul>{items.map((item) => <ContributionItem key={item.id} item={item} />)}</ul>}
      {cursor && <button type="button" className="btn btn-ghost min-h-11" disabled={loadingMore} onClick={loadOlder}>{t("loadOlder")}</button>}

      {!signedIn && (
        <Link href={`/login?next=${encodeURIComponent(`/dictionary/${wordId}#contributions`)}`} className="btn btn-primary min-h-11 self-start">{t("loginToContribute")}</Link>
      )}

      {signedIn && (
        <div>
          <button type="button" className="btn btn-ghost min-h-11" aria-expanded={formOpen} onClick={() => setFormOpen(!formOpen)}>{t("addContribution")}</button>
          {formOpen && (
            <form onSubmit={submit} className="mt-4 space-y-4">
              <fieldset>
                <legend className="mb-2 text-sm font-bold">{t("kind")}</legend>
                <div className="flex flex-wrap gap-2">
                  {KIND_ORDER.map((k) => (
                    <label key={k} className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-3 text-sm font-semibold ${kind === k ? "border-brand bg-brand-soft text-brand-dark" : "border-line"}`}>
                      <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => changeKind(k)} className="sr-only" />
                      {t(`kind_${k.toLowerCase()}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div>
                <label htmlFor="contribution-body" className="mb-1 block text-sm font-bold">{t(kind === "EXAMPLE" ? "bodyExample" : kind === "MEANING" ? "bodyMeaning" : "bodyComment")}</label>
                <textarea id="contribution-body" value={body} onChange={(e) => setBody(e.target.value)} onCompositionStart={() => { composingRef.current = true; }} onCompositionEnd={(e) => { composingRef.current = false; setBody(e.currentTarget.value); }} required maxLength={1000} rows={3} className="input w-full text-base!" />
              </div>
              {kind === "MEANING" && (
                <div>
                  <label htmlFor="contribution-language" className="mb-1 block text-sm font-bold">{t("language")}</label>
                  <select id="contribution-language" value={language} onChange={(e) => setLanguage(e.target.value as "vi" | "en")} className="input min-h-11 text-base!">
                    <option value="vi">Tiếng Việt</option>
                    <option value="en">English</option>
                  </select>
                </div>
              )}
              {kind !== "COMMENT" && (
                <div>
                  <label htmlFor="contribution-source" className="mb-1 block text-sm font-bold">{t("sourceNote")}</label>
                  <input id="contribution-source" value={sourceNote} onChange={(e) => setSourceNote(e.target.value)} required maxLength={300} className="input w-full min-h-11 text-base!" />
                  <p className="mt-1 text-xs text-muted">{t("sourceNoteHelp")}</p>
                </div>
              )}
              {kind === "EXAMPLE" && <>
                <div>
                  <label htmlFor="contribution-pinyin" className="mb-1 block text-sm font-bold">{t("pinyin")}</label>
                  <input id="contribution-pinyin" value={pinyin} onChange={(e) => setPinyin(e.target.value)} maxLength={250} className="input w-full min-h-11 text-base!" />
                </div>
                <div>
                  <label htmlFor="contribution-translation-vi" className="mb-1 block text-sm font-bold">{t("translationVi")}</label>
                  <input id="contribution-translation-vi" value={translationVi} onChange={(e) => setTranslationVi(e.target.value)} maxLength={1000} className="input w-full min-h-11 text-base!" />
                </div>
                <div>
                  <label htmlFor="contribution-translation-en" className="mb-1 block text-sm font-bold">{t("translationEn")}</label>
                  <input id="contribution-translation-en" value={translationEn} onChange={(e) => setTranslationEn(e.target.value)} maxLength={1000} className="input w-full min-h-11 text-base!" />
                </div>
              </>}
              {error && <p role="alert" className="text-sm font-semibold text-brand-dark">{error}</p>}
              <button type="submit" className="btn btn-primary min-h-11" disabled={submitting}>{submitting ? t("sending") : t("submit")}</button>
            </form>
          )}
          {sent && <p role="status" className="mt-3 text-sm font-semibold text-jade-dark">{t("sentForReview")}</p>}
        </div>
      )}
    </section>
  );
}
