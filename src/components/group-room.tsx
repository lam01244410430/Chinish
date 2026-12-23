"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { announceGroupChange, currentGroupId, ErrorAlert, readFailure, useGoalUnitLabel, type GoalUnit, type InlineError } from "./group-shared";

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
  members: Array<{ userId: string; alias: string | null; name: string | null; value: number; departed?: boolean }>;
  ranks: Record<string, number>;
};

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
  const goalUnitLabel = useGoalUnitLabel();
  const [error, setError] = useState<InlineError>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [leaveMemberCount, setLeaveMemberCount] = useState<number | null>(null);
  const inviteInput = useRef<HTMLInputElement>(null);
  const leaveTriggerButton = useRef<HTMLButtonElement>(null);
  const leaveDialog = useRef<HTMLDivElement>(null);
  const leaveCancelButton = useRef<HTMLButtonElement>(null);
  const members = room.members ?? [];
  const self = members.find((member) => member.userId === viewerId);
  const isOwner = self?.role === "OWNER";
  const isMember = Boolean(self);
  const goal = progress.goal ?? room.goal;

  useEffect(() => {
    if (isOwner) setInviteCode(sessionStorage.getItem(`chinish:invite:${room.id}`));
  }, [isOwner, room.id]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [router]);

  useEffect(() => {
    if (!leaveDialogOpen) return;
    const trigger = leaveTriggerButton.current;
    leaveCancelButton.current?.focus();
    function keepFocusInDialog(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setLeaveDialogOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = leaveDialog.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])",
      )).filter((element) => !element.hasAttribute("disabled") && element.getClientRects().length > 0);
      if (!focusable.length) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", keepFocusInDialog);
    return () => {
      document.removeEventListener("keydown", keepFocusInDialog);
      trigger?.focus();
    };
  }, [leaveDialogOpen]);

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
      if (response.status === 404) {
        announceGroupChange();
        router.push("/groups");
        router.refresh();
        return false;
      }
      if (response.status === 403 && isMember) {
        router.refresh();
        return false;
      }
      if (!response.ok) {
        const failure = await readFailure(response);
        setError({ code: failure.code ?? "internal", currentGroupId: currentGroupId(failure.details) });
        if (failure.code === "group_changed") router.refresh();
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
      announceGroupChange();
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
    if (await perform(
      `/api/groups/${encodeURIComponent(room.id)}/leave`,
      "POST",
      { expectedMemberCount: leaveMemberCount ?? room.memberCount },
      undefined,
      false,
    )) {
      announceGroupChange();
      router.push("/groups");
      router.refresh();
    }
  }

  async function openLeaveDialog() {
    await perform(`/api/groups/${encodeURIComponent(room.id)}`, "GET", undefined, (result) => {
      const memberCount = result?.memberCount;
      if (typeof memberCount !== "number") {
        setError({ code: "internal" });
        return;
      }
      setLeaveMemberCount(memberCount);
      setLeaveDialogOpen(true);
    }, false);
  }

  async function confirmLeaveRoom() {
    setLeaveDialogOpen(false);
    await leaveRoom();
  }

  async function deleteRoom() {
    if (await perform(`/api/groups/${encodeURIComponent(room.id)}`, "DELETE", undefined, undefined, false)) {
      announceGroupChange();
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
    : members.map((member) => ({ ...member, value: 0, departed: false, groupMember: member }));
  const progressPct = goal ? Math.min(100, Math.round(progress.total / goal.target * 100)) : 0;
  const confirmedLeaveMemberCount = leaveMemberCount ?? room.memberCount;
  const leaveDescription = isOwner
    ? confirmedLeaveMemberCount <= 1
      ? t("leaveOwnerLastDescription")
      : t("leaveOwnerTransferDescription")
    : t("leaveMemberDescription");

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-5">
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
              className="h-3 overflow-hidden rounded-full border border-line bg-paper"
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
                <li key={member.userId} className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-paper p-3${member.departed ? " opacity-60" : ""}`}>
                  <span className="w-7 shrink-0 text-center text-sm font-bold text-muted">{rank}</span>
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${groupMember?.online ? "bg-jade" : "bg-muted/40"}`} aria-label={groupMember?.online ? t("onlineStatus") : t("offlineStatus")} />
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                    <span className="min-w-0 break-words font-semibold">{displayName}</span>
                    {groupMember?.role === "OWNER" && <span className="shrink-0 rounded-full bg-paper px-2 py-1 text-xs font-bold text-muted">{t("ownerBadge")}</span>}
                    {member.departed && <span className="shrink-0 rounded-full bg-white px-2 py-1 text-xs font-bold text-muted">{t("departedBadge")}</span>}
                    {member.userId === viewerId && <span className="shrink-0 rounded-full bg-white px-2 py-1 text-xs font-bold text-muted">{t("you")}</span>}
                  </div>
                  {goal && <span className="ml-auto shrink-0 text-sm font-bold">{member.value} {goalUnitLabel(goal.unit)}</span>}
                  {isOwner && member.userId !== viewerId && !member.departed && (
                    <div className="flex basis-full flex-wrap gap-2 pl-16 sm:basis-auto sm:pl-0">
                      <ConfirmAction
                        label={t("transferOwner")}
                        confirmLabel={t("confirmTransferOwner")}
                        className="btn btn-ghost min-h-11 px-3 text-sm"
                        disabled={busy}
                        onConfirm={() => void perform(`/api/groups/${encodeURIComponent(room.id)}/owner`, "POST", { userId: member.userId })}
                      />
                      <ConfirmAction
                        label={t("removeMember")}
                        confirmLabel={t("confirmRemoveMember")}
                        className="btn btn-ghost min-h-11 text-brand px-3 text-sm"
                        disabled={busy}
                        onConfirm={() => void perform(`/api/groups/${encodeURIComponent(room.id)}/members/${encodeURIComponent(member.userId)}/remove`, "POST", {}).then((removed) => {
                          if (removed) announceGroupChange();
                        })}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
        <ErrorAlert error={error} />
      </div>

      <aside className="min-w-0">
        <section className="card min-w-0 space-y-3 p-4 sm:p-5">
          {isOwner && (
            <>
              <h2 className="text-lg font-bold">{t("inviteCode")}</h2>
              {inviteCode && (
                <input
                  ref={inviteInput}
                  aria-label={t("inviteCode")}
                  className="input min-h-14 border-transparent bg-paper text-center font-mono text-xl font-bold tracking-[0.25em] sm:text-2xl"
                  value={inviteCode}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                />
              )}
              <div className={inviteCode ? "grid grid-cols-2 gap-2" : "grid"}>
                {inviteCode && (
                  <button type="button" className="btn btn-ghost min-h-11 w-full" onClick={() => void copyInvite()}>
                    {copied ? t("copied") : t("copy")}
                  </button>
                )}
                <button
                  type="button"
                  className={`btn ${inviteCode ? "btn-ghost" : "btn-primary"} min-h-11 w-full`}
                  disabled={busy}
                  onClick={() => void createInvite()}
                >
                  {t("newInvite")}
                </button>
              </div>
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
          <button
            type="button"
            className="btn btn-ghost min-h-11 w-full text-brand"
            disabled={busy}
            ref={leaveTriggerButton}
            aria-haspopup="dialog"
            onClick={() => void openLeaveDialog()}
          >
            {t("leave")}
          </button>
        </section>
      </aside>

      {leaveDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          ref={leaveDialog}
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-room-title"
          aria-describedby="leave-room-description"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setLeaveDialogOpen(false);
          }}
        >
          <div className="card flex w-full max-w-sm flex-col gap-4 p-5">
            <h2 id="leave-room-title" className="text-lg font-bold">{t("leaveTitle")}</h2>
            <p id="leave-room-description" className="text-sm text-muted">{leaveDescription}</p>
            <div className="flex justify-end gap-3">
              <button
                ref={leaveCancelButton}
                type="button"
                className="btn btn-ghost min-h-11"
                onClick={() => setLeaveDialogOpen(false)}
              >
                {t("cancel")}
              </button>
              <button
                type="button"
                className="btn btn-primary min-h-11"
                disabled={busy}
                onClick={() => void confirmLeaveRoom()}
              >
                {t("confirmLeave")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
