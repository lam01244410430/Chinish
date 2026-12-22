"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

export type GoalUnit = "MINUTES" | "LESSONS" | "WORDS";
export type InlineError = { code: string; currentGroupId?: string } | null;
export const GROUP_CHANGED_KEY = "chinish:group-changed";

export function announceGroupChange() {
  try {
    localStorage.setItem(GROUP_CHANGED_KEY, String(Date.now()));
  } catch {}
}

export function clearGroupSessionData() {
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index);
      if (key?.startsWith("chinish:invite:")) sessionStorage.removeItem(key);
    }
    sessionStorage.removeItem("chinish:presence:conn");
  } catch {}
}

type ApiFailure = { code?: string; details?: unknown };

export async function readFailure(response: Response): Promise<ApiFailure> {
  const body = await response.json().catch(() => null);
  return body?.error && typeof body.error === "object" ? body.error as ApiFailure : {};
}

export function currentGroupId(details: unknown): string | undefined {
  if (!details || typeof details !== "object") return undefined;
  const groupId = (details as { currentGroupId?: unknown }).currentGroupId;
  return typeof groupId === "string" ? groupId : undefined;
}

export function useGoalUnitLabel() {
  const t = useTranslations("groups");
  return (unit: GoalUnit) => {
    switch (unit) {
      case "MINUTES": return t("goalUnits.MINUTES");
      case "LESSONS": return t("goalUnits.LESSONS");
      case "WORDS": return t("goalUnits.WORDS");
    }
  };
}

export function ErrorAlert({ error }: { error: InlineError }) {
  const t = useTranslations("groups");
  const common = useTranslations("common");
  if (!error) return null;
  const message = (() => {
    switch (error.code) {
      case "already_in_room": return t("errors.already_in_room");
      case "invalid_code": return t("errors.invalid_code");
      case "room_full": return t("errors.room_full");
      case "locked": return t("errors.locked");
      case "blocked": return t("errors.blocked");
      case "too_many_requests": return t("errors.too_many_requests");
      case "group_changed": return t("errors.group_changed");
      case "bad_request": return t("errors.bad_request");
      default: return common("error");
    }
  })();
  return (
    <div className="mt-3 rounded-xl border border-line bg-paper px-3 py-2 text-sm text-muted" role="alert">
      <p>{message}</p>
      {error.code === "already_in_room" && error.currentGroupId && (
        <Link className="mt-1 inline-flex min-h-11 items-center font-semibold underline" href={`/groups/${encodeURIComponent(error.currentGroupId)}`}>
          {t("goToCurrentGroup")}
        </Link>
      )}
    </div>
  );
}
