"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { api } from "@/lib/api";

export function CopyInviteButton({ code }: { code: string }) {
  const t = useTranslations("groups");
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-ghost min-h-11 px-3 py-1.5 text-xs"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(code);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? t("copied") : t("copyCode")}
    </button>
  );
}

export function GroupMembershipActions({ groupId, ownRole, members }: {
  groupId: string;
  ownRole: "OWNER" | "MEMBER" | null;
  members: Array<{ userId: string; name: string; role: string }>;
}) {
  const t = useTranslations("groups");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  if (!ownRole) return null;
  const transferCandidates = members.filter((member) => member.role !== "OWNER");

  async function run(action: () => Promise<unknown>, redirect = "/groups") {
    setBusy(true);
    setError(null);
    try {
      await action();
      setBusy(false);
      router.push(redirect);
      router.refresh();
    } catch {
      setError(t("errors.generic"));
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3" data-testid="group-actions">
      {error && <p role="alert" className="text-sm font-semibold text-brand">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-ghost min-h-11" disabled={busy} onClick={() => void run(() => api(`/api/groups/${groupId}/leave`, { method: "POST" }))}>
          {t("leave")}
        </button>
        {ownRole === "OWNER" && (
          <button
            type="button"
            className="btn btn-ghost min-h-11 border-brand text-brand"
            disabled={busy}
            onClick={() => {
              if (window.confirm(t("deleteConfirm"))) void run(() => api(`/api/groups/${groupId}`, { method: "DELETE" }));
            }}
          >
            {t("delete")}
          </button>
        )}
      </div>
      {ownRole === "OWNER" && transferCandidates.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-paper p-2">
          <label className="sr-only" htmlFor="transfer-owner-select">{t("transferOwner")}</label>
          <select id="transfer-owner-select" className="input min-h-11 max-w-56" value={target} onChange={(event) => setTarget(event.target.value)}>
            <option value="">{t("chooseMember")}</option>
            {transferCandidates.map((member) => <option key={member.userId} value={member.userId}>{member.name}</option>)}
          </select>
          <button
            type="button"
            className="btn btn-ghost min-h-11"
            disabled={busy || !target}
            onClick={() => void run(() => api(`/api/groups/${groupId}/transfer`, { body: { userId: target } }), `/groups/${groupId}`)}
          >
            {t("transferOwner")}
          </button>
        </div>
      )}
    </div>
  );
}
