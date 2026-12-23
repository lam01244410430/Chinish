"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ThumbsDown, ThumbsUp, UserRound, Reply } from "lucide-react";
import { useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, ClientApiError } from "@/lib/api";
import type { OwnContributionStatus, PublicContribution } from "@/server/contributions";
import { SectionHeading, WordDetailSectionCollapseContext } from "./word-detail";
import { TonePinyin } from "./tone-pinyin";

type Kind = "COMMENT" | "MEANING" | "EXAMPLE" | "HANVIET";
type ThreadPage = { items: PublicContribution[]; cursor: string | null; open: boolean; loading: boolean };
type ReplyDraft = { parentId: string; body: string; requestId: string; attemptedKey: string | null };

const KIND_ORDER: Kind[] = ["COMMENT", "MEANING", "EXAMPLE", "HANVIET"];

function ContributionItem({ item, wordId, wordHref, signedIn, isReply = false, replies, repliesOpen, repliesCursor, reactionBusyIds, reactionErrorId, replyComposer, onReact, onRetryReaction, onReply, onToggleReplies, onLoadMoreReplies }: {
  item: PublicContribution;
  wordId: string;
  wordHref?: string;
  signedIn: boolean;
  isReply?: boolean;
  replies?: PublicContribution[];
  repliesOpen?: boolean;
  repliesCursor?: string | null;
  reactionBusyIds: string[];
  reactionErrorId: string | null;
  replyComposer?: ReactNode;
  onReact: (id: string, reaction: "LIKE" | "DISLIKE" | null) => void;
  onRetryReaction: (id: string) => void;
  onReply: (item: PublicContribution) => void;
  onToggleReplies: (item: PublicContribution) => void;
  onLoadMoreReplies: (item: PublicContribution) => void;
}) {
  const t = useTranslations("contributions");
  const locale = useLocale();
  const loginHref = `/login?next=${encodeURIComponent(`${wordHref ?? "/dictionary"}#contributions`)}`;
  const actionClass = (pressed: boolean) => `inline-flex min-h-11 items-center gap-1 rounded-full border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${pressed ? "border-brand bg-brand-soft text-brand-dark" : "border-line text-muted"}`;
  return (
    <li className="min-w-0 rounded-xl bg-paper p-4">
      <div className="wrap-anywhere max-w-[75ch] whitespace-pre-wrap">{item.body}</div>
      {item.language && <p className="mt-1 text-sm text-muted">{item.language === "vi" ? t("languageVi") : t("languageEn")}</p>}
      {item.pinyin && <p className="mt-1 text-sm"><TonePinyin text={item.pinyin} /></p>}
      {item.translationVi && <p className="mt-1 text-sm" lang="vi">{item.translationVi}</p>}
      {item.translationEn && <p className="mt-1 text-sm text-muted" lang="en">{item.translationEn}</p>}
      {item.sourceNote && <p className="wrap-anywhere mt-2 text-xs text-muted">{item.sourceNote}</p>}
      <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
        {item.author?.image
          ? <img src={item.author.image} alt="" referrerPolicy="no-referrer" className="h-8 w-8 rounded-full object-cover" />
          : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-brand-dark"><UserRound aria-hidden="true" size={16} /></span>}
        <span className="text-sm font-medium">{item.author ? item.author.name : t("anonymous")}</span>
        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-dark">{t(`kind_${item.kind.toLowerCase()}`)}</span>
        <span className="text-xs text-muted">{new Date(item.createdAt).toLocaleDateString(locale === "zh" ? "zh-CN" : locale === "en" ? "en-US" : "vi-VN")}</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {signedIn ? <>
          <button type="button" className={actionClass(item.viewerReaction === "LIKE")} aria-label={t("like")} aria-pressed={item.viewerReaction === "LIKE"} disabled={reactionBusyIds.includes(item.id)} onClick={() => onReact(item.id, item.viewerReaction === "LIKE" ? null : "LIKE")}><ThumbsUp aria-hidden="true" size={16} />{item.likeCount}</button>
          <button type="button" className={actionClass(item.viewerReaction === "DISLIKE")} aria-label={t("dislike")} aria-pressed={item.viewerReaction === "DISLIKE"} disabled={reactionBusyIds.includes(item.id)} onClick={() => onReact(item.id, item.viewerReaction === "DISLIKE" ? null : "DISLIKE")}><ThumbsDown aria-hidden="true" size={16} />{item.dislikeCount}</button>
          {!isReply && <button type="button" className="btn btn-ghost min-h-11" onClick={() => onReply(item)}><Reply aria-hidden="true" size={16} />{t("reply")}</button>}
        </> : <>
          <Link href={loginHref} className={actionClass(false)}><ThumbsUp aria-hidden="true" size={16} />{item.likeCount}<span className="sr-only">{t("like")}</span></Link>
          <Link href={loginHref} className={actionClass(false)}><ThumbsDown aria-hidden="true" size={16} />{item.dislikeCount}<span className="sr-only">{t("dislike")}</span></Link>
          {!isReply && <Link href={loginHref} className="btn btn-ghost min-h-11"><Reply aria-hidden="true" size={16} />{t("reply")}</Link>}
        </>}
        {!isReply && item.replyCount > 0 && <button type="button" className="btn btn-ghost min-h-11" aria-expanded={Boolean(repliesOpen)} onClick={() => onToggleReplies(item)}>{repliesOpen ? t("hideReplies") : t("viewReplies", { count: item.replyCount })}</button>}
      </div>
      {reactionErrorId === item.id && <div role="alert" className="mt-2 text-sm text-brand-dark">{t("reactionError")} <button type="button" className="underline" onClick={() => onRetryReaction(item.id)}>{t("retry")}</button></div>}
      {!isReply && repliesOpen && (
        <ul className="mt-3 space-y-3 border-l-2 border-line pl-3">
          {replies?.map((reply) => <ContributionItem key={reply.id} item={reply} wordId={wordId} wordHref={wordHref} signedIn={signedIn} isReply reactionBusyIds={reactionBusyIds} reactionErrorId={reactionErrorId} onReact={onReact} onRetryReaction={onRetryReaction} onReply={onReply} onToggleReplies={onToggleReplies} onLoadMoreReplies={onLoadMoreReplies} />)}
          {repliesCursor && <li><button type="button" className="btn btn-ghost min-h-11" onClick={() => onLoadMoreReplies(item)}>{t("loadOlder")}</button></li>}
        </ul>
      )}
      {replyComposer}
    </li>
  );
}

export function WordContributions({ wordId, wordHref, initialItems, initialCursor, initialTotal, ownStatuses, signedIn }: {
  wordId: string;
  wordHref?: string;
  initialItems: PublicContribution[];
  initialCursor: string | null;
  initialTotal: number;
  ownStatuses: OwnContributionStatus[];
  signedIn: boolean;
}) {
  const sectionCollapse = useContext(WordDetailSectionCollapseContext);
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const collapsed = sectionCollapse?.isCollapsed("contributions") ?? localCollapsed;
  const onToggleCollapse = () => {
    if (sectionCollapse) sectionCollapse.toggleSection("contributions");
    else setLocalCollapsed((current) => !current);
  };
  const t = useTranslations("contributions");
  const locale = useLocale();
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [total, setTotal] = useState(initialTotal);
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
  const [attemptedKey, setAttemptedKey] = useState<string | null>(null);
  const [threads, setThreads] = useState<Record<string, ThreadPage>>({});
  const [reactionBusyIds, setReactionBusyIds] = useState<string[]>([]);
  const [reactionErrorId, setReactionErrorId] = useState<string | null>(null);
  const [reactionRetry, setReactionRetry] = useState<{ id: string; reaction: "LIKE" | "DISLIKE" | null } | null>(null);
  const [replyDraft, setReplyDraft] = useState<ReplyDraft | null>(null);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [replySent, setReplySent] = useState(false);
  const replyInputRef = useRef<HTMLTextAreaElement>(null);

  localeRef.current = locale;
  if (listLocale !== locale) {
    setListLocale(locale);
    setItems(initialItems);
    setCursor(initialCursor);
    setTotal(initialTotal);
    setThreads({});
  }

  // The word detail TOC has a "report error" entry that scrolls to this section; users expect
  // the contribution form itself, so opening it follows both TOC clicks and #report-error deep links.
  useEffect(() => {
    if (!signedIn) return;
    const openForm = () => {
      setFormOpen(true);
      window.requestAnimationFrame(() => document.getElementById("contribution-body")?.focus({ preventScroll: true }));
    };
    if (window.location.hash === "#report-error") openForm();
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[href="#report-error"]')) openForm();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [signedIn]);

  const loadOlder = async () => {
    if (!cursor || loadingMore) return;
    const requestLocale = locale;
    setLoadingMore(true);
    try {
      const data = await api<{ items: PublicContribution[]; nextCursor: string | null; total: number }>(
        `/api/words/${wordId}/contributions?cursor=${encodeURIComponent(cursor)}`,
      );
      if (localeRef.current !== requestLocale) return;
      setItems((prev) => [...prev, ...data.items]);
      setCursor(data.nextCursor);
      setTotal(data.total);
    } finally {
      setLoadingMore(false);
    }
  };

  const loadReplies = async (item: PublicContribution, cursor?: string) => {
    setThreads((prev) => ({ ...prev, [item.id]: { items: prev[item.id]?.items ?? [], cursor: prev[item.id]?.cursor ?? null, open: true, loading: true } }));
    try {
      const query = new URLSearchParams({ parentId: item.id });
      if (cursor) query.set("cursor", cursor);
      const data = await api<{ items: PublicContribution[]; nextCursor: string | null }>(`/api/words/${wordId}/contributions?${query}`);
      setThreads((prev) => ({
        ...prev,
        [item.id]: {
          items: cursor ? [...(prev[item.id]?.items ?? []), ...data.items] : data.items,
          cursor: data.nextCursor,
          open: true,
          loading: false,
        },
      }));
    } catch {
      setThreads((prev) => ({ ...prev, [item.id]: { ...(prev[item.id] ?? { items: [], cursor: null, open: true }), loading: false } }));
    }
  };

  const toggleReplies = (item: PublicContribution) => {
    const thread = threads[item.id];
    if (thread?.open) setThreads((prev) => ({ ...prev, [item.id]: { ...thread, open: false } }));
    else if (!thread?.items.length) void loadReplies(item);
    else setThreads((prev) => ({ ...prev, [item.id]: { ...thread, open: true } }));
  };

  const updateVisibleItem = (id: string, update: (item: PublicContribution) => PublicContribution) => {
    setItems((prev) => prev.map((item) => item.id === id ? update(item) : item));
    setThreads((prev) => Object.fromEntries(Object.entries(prev).map(([parentId, thread]) => [
      parentId,
      { ...thread, items: thread.items.map((item) => item.id === id ? update(item) : item) },
    ])));
  };

  const sendReaction = async (id: string, reaction: "LIKE" | "DISLIKE" | null) => {
    if (reactionBusyIds.includes(id)) return;
    setReactionBusyIds((previous) => [...previous, id]);
    setReactionRetry({ id, reaction });
    try {
      const result = await api<{ likeCount: number; dislikeCount: number; viewerReaction: "LIKE" | "DISLIKE" | null }>(
        `/api/words/${wordId}/contributions`,
        { method: "PATCH", body: { contributionId: id, reaction } },
      );
      updateVisibleItem(id, (item) => ({ ...item, ...result }));
      setReactionErrorId(null);
    } catch {
      setReactionErrorId(id);
    } finally {
      setReactionBusyIds((previous) => previous.filter((busyId) => busyId !== id));
    }
  };

  const updateReplyBody = (nextBody: string) => {
    setReplyDraft((current) => {
      if (!current) return current;
      const nextKey = JSON.stringify({ parentId: current.parentId, body: nextBody.trim() });
      return current.attemptedKey && current.attemptedKey !== nextKey
        ? { ...current, body: nextBody, requestId: crypto.randomUUID(), attemptedKey: null }
        : { ...current, body: nextBody };
    });
  };

  const startReply = (item: PublicContribution) => {
    if (replyDraft?.parentId === item.id) {
      requestAnimationFrame(() => replyInputRef.current?.focus());
      return;
    }
    setReplyDraft({ parentId: item.id, body: "", requestId: crypto.randomUUID(), attemptedKey: null });
    setReplyError(null);
    setReplySent(false);
    requestAnimationFrame(() => replyInputRef.current?.focus());
  };

  const submitReply = async (event: FormEvent) => {
    event.preventDefault();
    if (!replyDraft || composingRef.current) return;
    const normalizedBody = replyDraft.body.trim();
    const key = JSON.stringify({ parentId: replyDraft.parentId, body: normalizedBody });
    const requestIdForSend = replyDraft.attemptedKey && replyDraft.attemptedKey !== key ? crypto.randomUUID() : replyDraft.requestId;
    const attempted = { ...replyDraft, requestId: requestIdForSend, attemptedKey: key };
    setReplyDraft(attempted);
    setReplyError(null);
    try {
      await api(`/api/words/${wordId}/contributions`, {
        method: "POST",
        body: { requestId: requestIdForSend, kind: "COMMENT", body: normalizedBody, parentId: replyDraft.parentId },
      });
      setReplyDraft(null);
      setReplySent(true);
      router.refresh();
    } catch (err) {
      setReplyError(err instanceof ClientApiError && err.status === 429 ? t("quota") : err instanceof ClientApiError && err.status === 409 ? t("conflict") : t("invalid"));
    }
  };

  const changeKind = (next: Kind) => {
    setKind(next);
    setRequestId(crypto.randomUUID());
    setAttemptedKey(null);
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (composingRef.current) return;
    setError(null);
    setSent(false);
    setSubmitting(true);
    try {
      const payloadKey = JSON.stringify({
        kind,
        body: body.trim(),
        language: kind === "MEANING" ? language : null,
        sourceNote: kind === "COMMENT" ? null : sourceNote.trim() || null,
        pinyin: kind === "EXAMPLE" ? pinyin.trim() || null : null,
        translationVi: kind === "EXAMPLE" ? translationVi.trim() || null : null,
        translationEn: kind === "EXAMPLE" ? translationEn.trim() || null : null,
      });
      const requestIdForSend = attemptedKey && attemptedKey !== payloadKey ? crypto.randomUUID() : requestId;
      setRequestId(requestIdForSend);
      setAttemptedKey(payloadKey);
      const payload: Record<string, unknown> = { requestId: requestIdForSend, kind, body };
      if (kind === "MEANING") {
        payload.language = language;
        payload.sourceNote = sourceNote;
      }
      if (kind === "HANVIET" && sourceNote.trim()) {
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
      setAttemptedKey(null);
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

  const statusLabel = (status: OwnContributionStatus["status"], parentId: string | null) =>
    status === "PENDING" ? parentId ? t("status_pending_reply") : t("status_pending") : status === "APPROVED" ? t("status_approved") : status === "REJECTED" ? t("status_rejected") : t("status_hidden");

  return (
    <section id="contributions" tabIndex={-1} className="card space-y-3 p-4 sm:p-6" aria-label={t("title")}>
      <SectionHeading id="contributions" label={t("title")} count={total} expanded={!collapsed} onToggle={onToggleCollapse} />
      <div id="contributions-content" hidden={collapsed} className="ml-1 border-l-2 border-line pl-4">
      <p className="text-sm text-muted">{t("communityNote")}</p>

      {ownStatuses.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-bold">{t("yourSubmissions")}</h3>
          <ul className="space-y-1">
            {ownStatuses.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-dark">{t(`kind_${s.kind.toLowerCase()}`)}</span>
                <span className="text-muted">{new Date(s.createdAt).toLocaleDateString(locale === "zh" ? "zh-CN" : locale === "en" ? "en-US" : "vi-VN")}</span>
                <span className="font-semibold">{statusLabel(s.status, s.parentId)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {items.length > 0 && (
        <ul className="space-y-3">{items.map((item) => {
          const thread = threads[item.id];
          return (
            <ContributionItem
              key={item.id}
              item={item}
              wordId={wordId}
              wordHref={wordHref}
              signedIn={signedIn}
              replies={thread?.items}
              repliesOpen={thread?.open}
              repliesCursor={thread?.cursor}
              reactionBusyIds={reactionBusyIds}
              reactionErrorId={reactionErrorId}
              onReact={sendReaction}
              onRetryReaction={(id) => reactionRetry?.id === id && void sendReaction(id, reactionRetry.reaction)}
              onReply={startReply}
              onToggleReplies={toggleReplies}
              onLoadMoreReplies={(parent) => void loadReplies(parent, threads[parent.id]?.cursor ?? undefined)}
              replyComposer={replyDraft?.parentId === item.id ? (
                <form onSubmit={submitReply} className="mt-4 space-y-3 border-l-2 border-line pl-3">
                  <p className="wrap-anywhere text-sm font-semibold">{t("replyingTo")}: {item.body}</p>
                  <div>
                    <label htmlFor={`reply-body-${item.id}`} className="mb-1 block text-sm font-bold">{t("bodyComment")}</label>
                    <textarea
                      ref={replyInputRef}
                      id={`reply-body-${item.id}`}
                      value={replyDraft.body}
                      onChange={(event) => updateReplyBody(event.currentTarget.value)}
                      onCompositionStart={() => { composingRef.current = true; }}
                      onCompositionEnd={(event) => {
                        composingRef.current = false;
                        const value = event.currentTarget.value;
                        updateReplyBody(value);
                      }}
                      required
                      maxLength={1000}
                      rows={3}
                      className="input w-full text-base!"
                    />
                  </div>
                  {replyError && <p role="alert" className="text-sm font-semibold text-brand-dark">{replyError}</p>}
                  <button type="submit" className="btn btn-primary min-h-11">{t("submit")}</button>
                </form>
              ) : undefined}
            />
          );
        })}</ul>
      )}
      {cursor && <button type="button" className="btn btn-ghost min-h-11" disabled={loadingMore} onClick={loadOlder}>{t("loadOlder")}</button>}
      {replySent && <p role="status" className="text-sm font-semibold text-jade-dark">{t("sentForReview")}</p>}

      {!signedIn && (
        <Link href={`/login?next=${encodeURIComponent(`${wordHref ?? "/dictionary"}#contributions`)}`} className="btn btn-primary min-h-11 self-start">{t("loginToContribute")}</Link>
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
                <label htmlFor="contribution-body" className="mb-1 block text-sm font-bold">{t(kind === "EXAMPLE" ? "bodyExample" : kind === "MEANING" ? "bodyMeaning" : kind === "HANVIET" ? "bodyHanviet" : "bodyComment")}</label>
                <textarea id="contribution-body" value={body} onChange={(e) => setBody(e.target.value)} onCompositionStart={() => { composingRef.current = true; }} onCompositionEnd={(e) => { composingRef.current = false; setBody(e.currentTarget.value); }} required maxLength={1000} rows={3} className="input w-full text-base!" />
              </div>
              {kind === "MEANING" && (
                <div>
                  <label htmlFor="contribution-language" className="mb-1 block text-sm font-bold">{t("language")}</label>
                  <select id="contribution-language" value={language} onChange={(e) => setLanguage(e.target.value as "vi" | "en")} className="input min-h-11 text-base!">
                    <option value="vi">{t("languageVi")}</option>
                    <option value="en">{t("languageEn")}</option>
                  </select>
                </div>
              )}
              {kind !== "COMMENT" && (
                <div>
                  <label htmlFor="contribution-source" className="mb-1 block text-sm font-bold">{t("sourceNote")}</label>
                  <input id="contribution-source" value={sourceNote} onChange={(e) => setSourceNote(e.target.value)} required={kind !== "HANVIET"} maxLength={300} className="input w-full min-h-11 text-base!" />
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
      </div>
    </section>
  );
}
