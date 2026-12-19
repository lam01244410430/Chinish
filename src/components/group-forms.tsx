"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { api, ClientApiError } from "@/lib/api";

function errorMessage(error: unknown, t: ReturnType<typeof useTranslations>) {
  if (error instanceof ClientApiError && ["group_limit", "group_create_limit", "group_full", "invalid_invite_code", "bad_request"].includes(error.code)) {
    return t(`errors.${error.code === "bad_request" ? "invalidInput" : error.code}`);
  }
  return t("errors.generic");
}

export function GroupCreateForm() {
  const t = useTranslations("groups");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ groupId: string }>("/api/groups", {
        body: {
          name: String(form.get("name") ?? ""),
          weeklyGoalMinutes: Number(form.get("weeklyGoalMinutes") ?? 600),
          isPublic: form.get("visibility") !== "private",
        },
      });
      router.push(`/groups/${result.groupId}?created=1`);
    } catch (err) {
      setError(errorMessage(err, t));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" data-testid="group-create-form">
      <label className="text-sm font-semibold">
        {t("groupName")}
        <input className="input mt-1 min-h-11" name="name" required minLength={3} maxLength={60} placeholder={t("groupNamePlaceholder")} />
      </label>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <label className="text-sm font-semibold">
          {t("weeklyGoalMinutes")}
          <input className="input mt-1 min-h-11" name="weeklyGoalMinutes" type="number" required min={60} max={10000} step={30} defaultValue={600} inputMode="numeric" />
        </label>
        <label className="text-sm font-semibold">
          {t("visibility")}
          <select name="visibility" className="input mt-1 min-h-11" defaultValue="public">
            <option value="public">{t("public")}</option>
            <option value="private">{t("private")}</option>
          </select>
        </label>
      </div>
      <p className="text-xs text-muted">{t("goalHint")}</p>
      {error && <p role="alert" className="text-sm font-semibold text-brand">{error}</p>}
      <button type="submit" className="btn btn-primary min-h-11" disabled={busy}>{busy ? t("creating") : t("create")}</button>
    </form>
  );
}

export function GroupJoinCodeForm() {
  const t = useTranslations("groups");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ groupId: string }>("/api/groups/join", { body: { code: String(form.get("code") ?? "") } });
      router.push(`/groups/${result.groupId}`);
    } catch (err) {
      setError(err instanceof ClientApiError ? t("errors.invalidCode") : errorMessage(err, t));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex h-full flex-col gap-4" data-testid="group-join-form">
      <label className="text-sm font-semibold">
        {t("inviteCode")}
        <input className="input mt-1 min-h-11 uppercase tracking-[0.3em] font-bold" name="code" required minLength={6} maxLength={12} placeholder={t("codePlaceholder")} autoCapitalize="characters" />
      </label>
      <p className="text-xs text-muted">{t("joinHint")}</p>
      {error && <p role="alert" className="text-sm font-semibold text-brand">{error}</p>}
      <button type="submit" className="btn btn-jade mt-auto min-h-11" disabled={busy}>{busy ? t("joining") : t("join")}</button>
    </form>
  );
}

export function JoinGroupButton({ groupId }: { groupId: string }) {
  const t = useTranslations("groups");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <div className="flex items-center gap-2">
      {failed && <span role="alert" className="text-xs font-semibold text-brand">{t("errors.generic")}</span>}
      <button
        type="button"
        className="btn btn-primary min-h-11 px-3 py-1.5 text-xs"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setFailed(false);
          try {
            await api(`/api/groups/${encodeURIComponent(groupId)}/join`, { method: "POST" });
            router.push(`/groups/${groupId}`);
          } catch {
            setFailed(true);
            setBusy(false);
          }
        }}
      >
        {busy ? t("joining") : t("join")}
      </button>
    </div>
  );
}
