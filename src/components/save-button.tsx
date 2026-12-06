"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";

export function SaveButton({ wordId, initialSaved, signedIn }: { wordId: string; initialSaved: boolean; signedIn: boolean }) {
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

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={toggle} disabled={busy} aria-pressed={saved} className={`btn min-h-11 ${saved ? "btn-jade" : "btn-ghost"}`}>
        {saved ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
        {saved ? t("word.saved") : t("word.save")}
      </button>
      {failed && <span role="alert" className="text-xs text-brand">{t("common.error")}</span>}
    </span>
  );
}
