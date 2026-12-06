"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";

export function SaveButton({ wordId, initialSaved, signedIn, compact = false }: { wordId: string; initialSaved: boolean; signedIn: boolean; compact?: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function toggle() {
    if (!signedIn) return router.push(`/login?next=/dictionary/${wordId}`);
    setBusy(true);
    setFailed(false);
    try {
      await api("/api/review/cards", { method: saved ? "DELETE" : "POST", body: { wordId } });
      setSaved(!saved);
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const label = saved ? t("word.saved") : t("word.save");
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={toggle} disabled={busy} aria-pressed={saved} aria-label={compact ? label : undefined} title={compact ? label : undefined} className={`btn ${compact ? "h-9 min-h-9 w-9 !p-0" : "min-h-11"} ${saved ? "btn-jade" : "btn-ghost"}`}>
        {saved ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
        {compact ? <span className="sr-only">{label}</span> : label}
      </button>
      {failed && <span role="alert" className="text-xs text-brand">{t("common.error")}</span>}
    </span>
  );
}
