"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

type GoalUnit = "MINUTES" | "LESSONS" | "WORDS";
type Member = {
  userId: string;
  alias: string | null;
  name: string | null;
  role: "OWNER" | "MEMBER";
  joinedAt: Date | string;
  online: boolean;
};
type Room = {
  id: string;
  name: string;
  memberCount: number;
  capacity: number;
  goal: { unit: GoalUnit; target: number } | null;
  locked: boolean;
  visibility?: "PRIVATE" | "PUBLIC";
  onlineCount?: number;
  members?: Member[];
};
type WeeklyProgress = {
  goal: { unit: GoalUnit; target: number } | null;
  total: number;
  members: Array<{ userId: string; alias: string | null; name: string | null; value: number }>;
  ranks: Record<string, number>;
};
type ApiFailure = { code?: string; details?: unknown };
type InlineError = { code: string; currentGroupId?: string } | null;

async function readFailure(response: Response): Promise<ApiFailure> {
  const body = await response.json().catch(() => null);
  return body?.error && typeof body.error === "object" ? body.error as ApiFailure : {};
}

function currentGroupId(details: unknown): string | undefined {
  if (!details || typeof details !== "object") return undefined;
  const groupId = (details as { currentGroupId?: unknown }).currentGroupId;
  return typeof groupId === "string" ? groupId : undefined;
}

function ErrorAlert({ error }: { error: InlineError }) {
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

function ConfirmAction({
  label,
  confirmLabel,
  onConfirm,
  className = "btn btn-ghost",
  disabled = false,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  className?: string;
  disabled?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const timeout = window.setTimeout(() => setConfirming(false), 4_000);
    return () => window.clearTimeout(timeout);
  }, [confirming]);
  return (
    <button
      type="button"
      className={`${className} min-h-11`}
      disabled={disabled}
      onClick={() => {
        if (!confirming) {
          setConfirming(true);
          return;
        }
        setConfirming(false);
        onConfirm();
      }}
    >
      {confirming ? confirmLabel : label}
    </button>
  );
}

export function GroupRoom({ room, viewerId, progress }: {
  room: Room;
  viewerId: string;
  progress: WeeklyProgress;
}) {
  const t = useTranslations("groups");
  const router = useRouter();
  const goalUnitLabel = (unit: GoalUnit) => {
    switch (unit) {
      case "MINUTES": return t("goalUnits.MINUTES");
      case "LESSONS": return t("goalUnits.LESSONS");
      case "WORDS": return t("goalUnits.WORDS");
    }
  };
  const [error, setError] = useState<InlineError>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const inviteInput = useRef<HTMLInputElement>(null);
  const members = room.members ?? [];
  const self = members.find((member) => member.userId === viewerId);
  const isOwner = self?.role === "OWNER";
  const isMember = Boolean(self);
  const goal = progress.goal ?? room.goal;

  useEffect(() => {
    if (isOwner) setInviteCode(sessionStorage.getItem(`chinish:invite:${room.id}`));
  }, [isOwner, room.id]);

  async function perform(
    url: string,
    method: string,
    body?: object,
    onSuccess?: (result: Record<string, unknown> | null) => void,
    refreshAfter = true,
  ): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
      });
      if (response.status === 404 || (response.status === 403 && isMember)) {
        router.refresh();
        router.push("/groups");
        router.refresh();
        return false;
      }
      if (!response.ok) {
        const failure = await readFailure(response);
        setError({ code: failure.code ?? "internal", currentGroupId: currentGroupId(failure.details) });
        return false;
      }
      const result = await response.json().catch(() => null) as Record<string, unknown> | null;
      onSuccess?.(result);
      if (refreshAfter) router.refresh();
      return true;
    } catch {
      setError({ code: "internal" });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function joinRoom() {
    const joined = await perform(`/api/groups/${encodeURIComponent(room.id)}/join`, "POST");
    if (joined) {
      router.push(`/groups/${encodeURIComponent(room.id)}`);
      router.refresh();
    }
  }

  async function createInvite() {
    await perform(`/api/groups/${encodeURIComponent(room.id)}/invite`, "POST", undefined, (result) => {
      const code = result?.inviteCode;
      if (typeof code === "string") {
        sessionStorage.setItem(`chinish:invite:${room.id}`, code);
        setInviteCode(code);
      }
    });
  }

  async function revokeInvite() {
    await perform(`/api/groups/${encodeURIComponent(room.id)}/invite`, "DELETE", undefined, () => {
      sessionStorage.removeItem(`chinish:invite:${room.id}`);
      setInviteCode(null);
    });
  }

  async function leaveRoom() {
    if (await perform(`/api/groups/${encodeURIComponent(room.id)}/leave`, "POST", undefined, undefined, false)) {
      router.push("/groups");
      router.refresh();
    }
  }

  async function deleteRoom() {
    if (await perform(`/api/groups/${encodeURIComponent(room.id)}`, "DELETE", undefined, undefined, false)) {
      sessionStorage.removeItem(`chinish:invite:${room.id}`);
      router.push("/groups");
      router.refresh();
    }
  }

  async function copyInvite() {
    if (!inviteCode) return;
    try {
      await navigator.clipboard.writeText(inviteCode);
    } catch {
      const input = inviteInput.current;
      if (input) {
        input.select();
        input.setSelectionRange(0, input.value.length);
        document.execCommand("copy");
      }
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1_500);
  }

  if (!isMember) {
    const disabledLabel = room.locked ? t("locked") : room.memberCount >= room.capacity ? t("full") : null;
    return (
      <div className="mx-auto w-full max-w-3xl">
        <h1 className="mb-4 break-words text-2xl font-extrabold">{room.name}</h1>
        <section className="card min-w-0 p-4 sm:p-6">
          <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <span className="inline-flex rounded-full bg-paper px-3 py-1 text-xs font-bold">
                {t("public")}
              </span>
              <p className="mt-3 text-sm text-muted">{t("roomMembers", { members: room.memberCount, capacity: room.capacity })}</p>
              {room.goal && <p className="mt-1 text-sm text-muted">{room.goal.target} {goalUnitLabel(room.goal.unit)}</p>}
            </div>
            <button type="button" className="btn btn-primary min-h-11 sm:min-w-28" disabled={Boolean(disabledLabel) || busy} onClick={() => void joinRoom()}>
              {disabledLabel ?? t("join")}
            </button>
          </div>
          <ErrorAlert error={error} />
        </section>
      </div>
    );
  }

  const activeMembers = goal
    ? progress.members.map((member) => ({ ...member, groupMember: members.find((current) => current.userId === member.userId) }))
    : members.map((member) => ({ ...member, value: 0, groupMember: member }));
  const progressPct = goal ? Math.min(100, Math.round(progress.total / goal.target * 100)) : 0;

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <main className="order-2 min-w-0 space-y-5 lg:order-1">
        <section className="card min-w-0 p-4 sm:p-5">
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <h1 className="break-words text-2xl font-extrabold">{room.name}</h1>
            <span className="inline-flex w-fit shrink-0 rounded-full bg-paper px-3 py-1 text-xs font-bold">
              {room.visibility === "PUBLIC" ? t("public") : t("private")}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
            <span>{t("roomMembers", { members: room.memberCount, capacity: room.capacity })}</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-jade" aria-hidden />
              {t("onlineCount", { count: room.onlineCount ?? 0 })}
            </span>
          </div>
        </section>

        {goal && (
          <section className="card min-w-0 p-4 sm:p-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
              <h2>{t("weeklyGoal")}</h2>
              <span className="text-muted">{progress.total}/{goal.target} {goalUnitLabel(goal.unit)}</span>
            </div>
            <div
              className="h-3 overflow-hidden rounded-full bg-paper"
              role="progressbar"
              aria-valuenow={Math.min(progress.total, goal.target)}
              aria-valuemin={0}
              aria-valuemax={goal.target}
              aria-label={t("weeklyGoal")}
            >
              <div className="h-full rounded-full bg-jade transition-all" style={{ width: `${progressPct}%` }} />
            </div>
          </section>
        )}

        <section className="card min-w-0 p-4 sm:p-5">
          <h2 className="mb-3 text-lg font-bold">{t("members")}</h2>
          <ol className="space-y-2">
            {activeMembers.map((member, index) => {
              const groupMember = member.groupMember;
              const displayName = member.alias?.trim() || member.name?.trim() || t("memberFallback");
              const rank = goal ? progress.ranks[member.userId] ?? index + 1 : index + 1;
              return (
                <li key={member.userId} className="flex min-w-0 flex-col gap-2 rounded-xl bg-paper p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-7 shrink-0 text-center text-sm font-bold text-muted">{rank}</span>
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${groupMember?.online ? "bg-jade" : "bg-muted/40"}`} aria-label={groupMember?.online ? t("onlineStatus") : t("offlineStatus")} />
                    <span className="min-w-0 break-words font-semibold">{displayName}</span>
                    {groupMember?.role === "OWNER" && <span className="shrink-0 rounded-full bg-paper px-2 py-1 text-xs font-bold text-muted">{t("ownerBadge")}</span>}
                    {member.userId === viewerId && <span className="shrink-0 rounded-full bg-white px-2 py-1 text-xs font-bold text-muted">{t("you")}</span>}
                  </div>
                  {goal && <span className="pl-10 text-sm font-bold sm:pl-0">{member.value} {goalUnitLabel(goal.unit)}</span>}
                  {isOwner && member.userId !== viewerId && (
                    <div className="flex flex-wrap gap-2 pl-10 sm:pl-0">
                      <ConfirmAction
                        label={t("transferOwner")}
                        confirmLabel={t("confirmTransferOwner")}
                        className="btn btn-ghost px-3 text-sm"
                        disabled={busy}
                        onConfirm={() => void perform(`/api/groups/${encodeURIComponent(room.id)}/owner`, "POST", { userId: member.userId })}
                      />
                      <ConfirmAction
                        label={t("removeMember")}
                        confirmLabel={t("confirmRemoveMember")}
                        className="btn btn-primary px-3 text-sm"
                        disabled={busy}
                        onConfirm={() => void perform(`/api/groups/${encodeURIComponent(room.id)}/members/${encodeURIComponent(member.userId)}/remove`, "POST", {})}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
        <ErrorAlert error={error} />
      </main>

      <aside className="order-1 min-w-0 lg:order-2">
        <section className="card min-w-0 space-y-3 p-4 sm:p-5">
          {isOwner && (
            <>
              <h2 className="text-lg font-bold">{t("inviteCode")}</h2>
              {inviteCode && (
                <div className="space-y-2">
                  <input
                    ref={inviteInput}
                    aria-label={t("inviteCode")}
                    className="input min-h-14 text-center font-mono text-xl font-bold tracking-[0.25em] sm:text-2xl"
                    value={inviteCode}
                    readOnly
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <button type="button" className="btn btn-ghost min-h-11 w-full" onClick={() => void copyInvite()}>
                    {copied ? t("copied") : t("copy")}
                  </button>
                </div>
              )}
              <button type="button" className="btn btn-primary min-h-11 w-full" disabled={busy} onClick={() => void createInvite()}>
                {t("newInvite")}
              </button>
              <ConfirmAction
                label={t("revokeInvite")}
                confirmLabel={t("confirmRevokeInvite")}
                className="btn btn-ghost w-full"
                disabled={busy}
                onConfirm={() => void revokeInvite()}
              />
              <div className="border-t border-line pt-3">
                <button
                  type="button"
                  className="btn btn-ghost min-h-11 w-full"
                  disabled={busy}
                  onClick={() => void perform(`/api/groups/${encodeURIComponent(room.id)}`, "PATCH", { locked: !room.locked })}
                >
                  {room.locked ? t("unlock") : t("lock")}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost mt-2 min-h-11 w-full"
                  disabled={busy}
                  onClick={() => void perform(`/api/groups/${encodeURIComponent(room.id)}`, "PATCH", { visibility: room.visibility === "PUBLIC" ? "PRIVATE" : "PUBLIC" })}
                >
                  {room.visibility === "PUBLIC" ? t("makePrivate") : t("makePublic")}
                </button>
                <ConfirmAction
                  label={t("delete")}
                  confirmLabel={t("confirmDelete")}
                  className="btn btn-primary mt-2 w-full"
                  disabled={busy}
                  onConfirm={() => void deleteRoom()}
                />
              </div>
            </>
          )}
          <ConfirmAction
            label={t("leave")}
            confirmLabel={t("confirmLeave")}
            className="btn btn-primary w-full"
            disabled={busy}
            onConfirm={() => void leaveRoom()}
          />
        </section>
      </aside>
    </div>
  );
}
