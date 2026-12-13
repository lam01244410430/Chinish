"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { ChinishIcon } from "./chinish-icons";
import styles from "./dictionary-search.module.css";

export function SaveButton({ wordId, wordHref, initialSaved, signedIn, compact = false, variant, pending = false, onStatus }: { wordId: string; wordHref?: string; initialSaved: boolean; signedIn: boolean; compact?: boolean; variant?: "pill"; pending?: boolean; onStatus?: (status: "saved" | "unsaved" | "saveFailed") => void }) {
  const t = useTranslations();
  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const request = useRef(false);
  const status = useRef(initialSaved);
  useEffect(() => {
    if (status.current === initialSaved) return;
    status.current = initialSaved;
    if (!request.current) setSaved(initialSaved);
  }, [initialSaved]);

  async function toggle() {
    if (request.current || pending) return;
    if (!signedIn) return router.push(`/login?next=${encodeURIComponent(wordHref ?? window.location.pathname + window.location.search)}`);
    const initialStatus = status.current;
    request.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await api("/api/review/cards", { method: saved ? "DELETE" : "POST", body: { wordId } });
      setSaved(!saved);
      onStatus?.(saved ? "unsaved" : "saved");
      router.refresh();
    } catch {
      if (status.current !== initialStatus) setSaved(status.current);
      if (onStatus) onStatus("saveFailed");
      else setFailed(true);
    } finally {
      request.current = false;
      setBusy(false);
    }
  }

  const label = saved ? t("word.saved") : t("word.save");
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={toggle} disabled={busy || pending} aria-pressed={pending ? undefined : saved} aria-label={compact ? label : undefined} title={compact ? label : undefined} className={`btn ${compact ? "h-9 min-h-9 w-9 !p-0" : "min-h-11"} ${saved ? "btn-jade" : "btn-ghost"} ${variant ? `rounded-full! ${styles.iconPress}` : ""}`}>
        {variant ? <ChinishIcon name={saved ? "bookmark-filled" : "bookmark"} size={18} /> : saved ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
        {compact ? <span className="sr-only">{label}</span> : label}
      </button>
      {failed && <span role="alert" className="text-xs text-brand">{t("common.error")}</span>}
    </span>
  );
}
