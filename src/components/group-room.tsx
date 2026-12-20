"use client";

import { Clipboard, KeyRound, Settings2, Target, UsersRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { announceGroupChange, currentGroupId, ErrorAlert, readFailure, useGoalUnitLabel, type GoalUnit, type InlineError } from "./group-shared";
import { Avatar, AvatarFallback } from "./ui/avatar";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "./ui/dialog";
import { Input } from "./ui/input";
import { Progress } from "./ui/progress";
import { Separator } from "./ui/separator";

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

function ConfirmAction({
  label,
  confirmLabel,
  description,
  onConfirm,
  destructive = false,
  disabled = false,
}: {
  label: string;
  confirmLabel: string;
  description: string;
  onConfirm: () => void;
  destructive?: boolean;
  disabled?: boolean;
}) {
  const t = useTranslations("groups");
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className={destructive ? "text-ds-destructive" : undefined} disabled={disabled}>{label}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">{t("cancel")}</Button></DialogClose>
          <DialogClose asChild><Button variant={destructive ? "destructive" : "primary"} disabled={disabled} onClick={onConfirm}>{confirmLabel}</Button></DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
  const inviteInput = useRef<HTMLInputElement>(null);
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
    if (await perform(`/api/groups/${encodeURIComponent(room.id)}/leave`, "POST", undefined, undefined, false)) {
      announceGroupChange();
      router.push("/groups");
      router.refresh();
    }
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
        <Card className="min-w-0">
          <CardHeader className="border-b border-ds-line bg-ds-paper">
            <UsersRound className="mb-1 size-6 text-brand-dark" aria-hidden />
            <h1 className="wrap-anywhere text-ds-display font-extrabold tracking-tight">{room.name}</h1>
          </CardHeader>
          <CardContent className="pt-5 sm:pt-6">
            <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <Badge variant="outline">{t("public")}</Badge>
                <p className="mt-3 text-sm text-ds-muted">{t("roomMembers", { members: room.memberCount, capacity: room.capacity })}</p>
                {room.goal && <p className="mt-1 text-sm text-ds-muted">{room.goal.target} {goalUnitLabel(room.goal.unit)}</p>}
              </div>
              <Button className="sm:min-w-28" disabled={Boolean(disabledLabel)} loading={busy} onClick={() => void joinRoom()}>
                {disabledLabel ?? t("join")}
              </Button>
            </div>
            <ErrorAlert error={error} />
          </CardContent>
        </Card>
      </div>
    );
  }

  const activeMembers = goal
    ? progress.members.map((member) => ({ ...member, groupMember: members.find((current) => current.userId === member.userId) }))
    : members.map((member) => ({ ...member, value: 0, groupMember: member }));
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Card className="min-w-0 bg-ds-paper lg:col-span-2">
        <CardHeader className="flex items-start gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-ds-control bg-brand-soft text-brand-dark">
            <UsersRound className="size-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="wrap-anywhere text-ds-display font-extrabold tracking-tight">{room.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ds-muted">
              <Badge variant="outline">{room.visibility === "PUBLIC" ? t("public") : t("private")}</Badge>
              <Badge variant="success">{t("onlineCount", { count: room.onlineCount ?? 0 })}</Badge>
              <span>{t("roomMembers", { members: room.memberCount, capacity: room.capacity })}</span>
            </div>
          </div>
        </CardHeader>
      </Card>
      <div className="min-w-0 space-y-5">
        {goal && (
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2"><Target className="size-5 text-brand-dark" aria-hidden />{t("weeklyGoal")}</CardTitle>
              <Badge variant="brand" className="tabular-nums">{progress.total}/{goal.target} {goalUnitLabel(goal.unit)}</Badge>
            </CardHeader>
            <CardContent><Progress value={progress.total} max={goal.target} aria-label={t("weeklyGoal")} /></CardContent>
          </Card>
        )}

        <Card>
          <CardHeader><CardTitle>{t("members")}</CardTitle></CardHeader>
          <CardContent>
            <ol className="divide-y divide-ds-line">
              {activeMembers.map((member, index) => {
                const groupMember = member.groupMember;
                const displayName = member.alias?.trim() || member.name?.trim() || t("memberFallback");
                const rank = goal ? progress.ranks[member.userId] ?? index + 1 : index + 1;
                return (
                  <li key={member.userId} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0">
                    <span className="w-5 shrink-0 text-center text-sm font-bold tabular-nums text-ds-muted">{rank}</span>
                    <Avatar aria-hidden><AvatarFallback>{Array.from(displayName)[0]}</AvatarFallback></Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="wrap-anywhere font-semibold">{displayName}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <Badge variant={groupMember?.online ? "success" : "muted"} aria-label={groupMember?.online ? t("onlineStatus") : t("offlineStatus")}>{groupMember?.online ? t("onlineStatus") : t("offlineStatus")}</Badge>
                        {groupMember?.role === "OWNER" && <Badge variant="outline">{t("ownerBadge")}</Badge>}
                        {member.userId === viewerId && <Badge variant="brand">{t("you")}</Badge>}
                      </div>
                    </div>
                    {goal && <span className="ml-auto shrink-0 text-sm font-bold">{member.value} {goalUnitLabel(goal.unit)}</span>}
                    {isOwner && member.userId !== viewerId && (
                      <div className="flex basis-full flex-wrap gap-2">
                        <ConfirmAction
                          label={t("transferOwner")}
                          confirmLabel={t("confirmTransferOwner")}
                          description={t("transferDescription")}
                          disabled={busy}
                          onConfirm={() => void perform(`/api/groups/${encodeURIComponent(room.id)}/owner`, "POST", { userId: member.userId })}
                        />
                        <ConfirmAction
                          label={t("removeMember")}
                          confirmLabel={t("confirmRemoveMember")}
                          description={t("removeDescription")}
                          destructive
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
          </CardContent>
        </Card>
        <ErrorAlert error={error} />
      </div>

      <aside className="grid min-w-0 content-start gap-4">
        {isOwner && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><KeyRound className="size-5 text-brand-dark" aria-hidden />{t("inviteCode")}</CardTitle>
              {!inviteCode && <CardDescription>{t("inviteEmpty")}</CardDescription>}
            </CardHeader>
            <CardContent className="grid gap-2">
              {inviteCode && (
                <Input
                  ref={inviteInput}
                  aria-label={t("inviteCode")}
                  className="min-h-14 bg-ds-paper text-center font-mono text-xl font-bold tracking-[0.25em]"
                  value={inviteCode}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                />
              )}
              <div className="flex flex-wrap gap-2 [&>*]:flex-1">
                {inviteCode && (
                  <Button variant="secondary" size="sm" onClick={() => void copyInvite()}>
                    <Clipboard className="size-4" aria-hidden />
                    {copied ? t("copied") : t("copy")}
                  </Button>
                )}
                <Button
                  variant={inviteCode ? "outline" : "primary"}
                  size="sm"
                  disabled={busy}
                  onClick={() => void createInvite()}
                >
                  {t("newInvite")}
                </Button>
              </div>
              <ConfirmAction
                label={t("revokeInvite")}
                confirmLabel={t("confirmRevokeInvite")}
                description={t("revokeDescription")}
                destructive
                disabled={busy}
                onConfirm={() => void revokeInvite()}
              />
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Settings2 className="size-5 text-brand-dark" aria-hidden />{t("roomControls")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {isOwner && <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void perform(`/api/groups/${encodeURIComponent(room.id)}`, "PATCH", { locked: !room.locked })}
              >
                {room.locked ? t("unlock") : t("lock")}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void perform(`/api/groups/${encodeURIComponent(room.id)}`, "PATCH", { visibility: room.visibility === "PUBLIC" ? "PRIVATE" : "PUBLIC" })}
              >
                {room.visibility === "PUBLIC" ? t("makePrivate") : t("makePublic")}
              </Button>
              <Separator className="my-1" />
              <ConfirmAction
                label={t("delete")}
                confirmLabel={t("confirmDelete")}
                description={t("deleteDescription")}
                destructive
                disabled={busy}
                onConfirm={() => void deleteRoom()}
              />
            </>}
            <ConfirmAction
              label={t("leave")}
              confirmLabel={t("confirmLeave")}
              description={t("leaveDescription")}
              destructive
              disabled={busy}
              onConfirm={() => void leaveRoom()}
            />
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}
