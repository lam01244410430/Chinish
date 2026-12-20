"use client";

import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "./ui/button";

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
      case "bad_request": return t("errors.bad_request");
      default: return common("error");
    }
  })();
  return (
    <div className="mt-3 rounded-ds-control bg-ds-destructive-soft p-3 text-sm text-ds-destructive" role="alert">
      <p className="flex items-start gap-2 font-semibold"><AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />{message}</p>
      {error.code === "already_in_room" && error.currentGroupId && (
        <Button asChild variant="link" size="sm" className="mt-1 px-0">
          <Link href={`/groups/${encodeURIComponent(error.currentGroupId)}`}>{t("goToCurrentGroup")}</Link>
        </Button>
      )}
    </div>
  );
}
