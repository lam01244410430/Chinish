"use client";

import { ArrowRight, KeyRound, Plus, UsersRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { announceGroupChange, currentGroupId, ErrorAlert, readFailure, useGoalUnitLabel, type GoalUnit, type InlineError } from "./group-shared";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { EmptyState } from "./ui/empty-state";
import { Input } from "./ui/input";
import { Progress } from "./ui/progress";
import { NativeSelect } from "./ui/native-select";

type GroupCard = {
  id: string;
  name: string;
  memberCount: number;
  capacity: number;
  goal: { unit: GoalUnit; target: number } | null;
  locked: boolean;
  onlineCount: number;
  progress: number;
};
type LobbyPage = { items: GroupCard[]; nextCursor: string | null };

const defaultTargets: Record<GoalUnit, number> = { MINUTES: 300, LESSONS: 20, WORDS: 100 };

function InviteForm() {
  const t = useTranslations("groups");
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<InlineError>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/groups/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim().toUpperCase() }),
        cache: "no-store",
      });
      if (!response.ok) {
        const failure = await readFailure(response);
        setError({ code: failure.code ?? "internal", currentGroupId: currentGroupId(failure.details) });
        return;
      }
      const member = await response.json() as { groupId: string };
      announceGroupChange();
      router.push(`/groups/${encodeURIComponent(member.groupId)}`);
      router.refresh();
    } catch {
      setError({ code: "internal" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="min-w-0">
      <CardHeader>
        <KeyRound className="mb-1 size-5 text-brand-dark" aria-hidden />
        <CardTitle id="group-invite-label">{t("inviteTitle")}</CardTitle>
        <CardDescription>{t("inviteDescription")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-3">
          <Input
            id="group-invite-code"
            aria-labelledby="group-invite-label"
            className="font-mono uppercase tracking-widest placeholder:font-sans placeholder:normal-case placeholder:tracking-normal"
            value={code}
            placeholder={t("invitePlaceholder")}
            maxLength={6}
            minLength={6}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            required
          />
          <Button type="submit" variant="outline" loading={busy} disabled={code.trim().length !== 6}>
            {t("inviteSubmit")}
            <ArrowRight className="size-4" aria-hidden />
          </Button>
          <ErrorAlert error={error} />
        </form>
      </CardContent>
    </Card>
  );
}

function CreateForm() {
  const t = useTranslations("groups");
  const router = useRouter();
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<"PRIVATE" | "PUBLIC">("PRIVATE");
  const [goalUnit, setGoalUnit] = useState<GoalUnit>("MINUTES");
  const [goalTarget, setGoalTarget] = useState(defaultTargets.MINUTES);
  const [error, setError] = useState<InlineError>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), visibility, goalUnit, goalTarget }),
        cache: "no-store",
      });
      if (!response.ok) {
        const failure = await readFailure(response);
        setError({ code: failure.code ?? "internal", currentGroupId: currentGroupId(failure.details) });
        return;
      }
      const result = await response.json() as { group: { id: string }; inviteCode: string };
      announceGroupChange();
      sessionStorage.setItem(`chinish:invite:${result.group.id}`, result.inviteCode);
      router.push(`/groups/${encodeURIComponent(result.group.id)}`);
      router.refresh();
    } catch {
      setError({ code: "internal" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="min-w-0">
      <CardHeader>
        <Plus className="mb-1 size-5 text-brand-dark" aria-hidden />
        <CardTitle>{t("createTitle")}</CardTitle>
        <CardDescription>{t("createDescription")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label htmlFor="group-name" className="mb-1 block text-sm font-semibold">{t("name")}</label>
            <Input
              id="group-name"
              value={name}
              minLength={2}
              maxLength={60}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("namePlaceholder")}
              required
            />
          </div>
          <fieldset>
            <legend className="mb-1 text-sm font-semibold">{t("visibility")}</legend>
            <div className="grid grid-cols-2 gap-2">
              {(["PRIVATE", "PUBLIC"] as const).map((value) => (
                <label
                  key={value}
                  className={`flex min-h-ds-target cursor-pointer items-center justify-center rounded-ds-control border px-2 text-center text-sm font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-dark ${
                    visibility === value ? "border-brand bg-brand-soft text-brand-dark" : "border-ds-control bg-ds-surface hover:bg-ds-paper"
                  }`}
                >
                  <input
                    type="radio"
                    name="group-visibility"
                    value={value}
                    checked={visibility === value}
                    onChange={() => setVisibility(value)}
                    className="sr-only"
                  />
                  {value === "PRIVATE" ? t("private") : t("public")}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <label htmlFor="group-goal-unit" className="mb-1 block text-sm font-semibold">{t("goalUnit")}</label>
              <NativeSelect
                id="group-goal-unit"
                className="ps-2"
                value={goalUnit}
                onChange={(event) => {
                  const nextUnit = event.target.value as GoalUnit;
                  setGoalUnit(nextUnit);
                  setGoalTarget(defaultTargets[nextUnit]);
                }}
              >
                <option value="MINUTES">{t("goalUnits.MINUTES")}</option>
                <option value="LESSONS">{t("goalUnits.LESSONS")}</option>
                <option value="WORDS">{t("goalUnits.WORDS")}</option>
              </NativeSelect>
            </div>
            <div className="min-w-0">
              <label htmlFor="group-goal-target" className="mb-1 block text-sm font-semibold">{t("goalTarget")}</label>
              <Input
                id="group-goal-target"
                className="px-2"
                type="number"
                min={1}
                max={100_000}
                value={goalTarget}
                onChange={(event) => setGoalTarget(Number(event.target.value))}
                required
              />
            </div>
          </div>
          <Button type="submit" className="w-full" loading={busy} disabled={name.trim().length < 2}>
            {t("create")}
          </Button>
          <p className="text-ds-caption text-ds-muted">{t("trackingNote")}</p>
          <ErrorAlert error={error} />
        </form>
      </CardContent>
    </Card>
  );
}

export function GroupLobby({ initialLobby }: { initialLobby: LobbyPage }) {
  const t = useTranslations("groups");
  const router = useRouter();
  const goalUnitLabel = useGoalUnitLabel();
  const [items, setItems] = useState(initialLobby.items);
  const [nextCursor, setNextCursor] = useState(initialLobby.nextCursor);
  const [joining, setJoining] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<InlineError>(null);
  const [joinError, setJoinError] = useState<{ groupId: string; error: InlineError } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  async function joinRoom(groupId: string) {
    setJoining(groupId);
    setJoinError(null);
    try {
      const response = await fetch(`/api/groups/${encodeURIComponent(groupId)}/join`, {
        method: "POST",
        cache: "no-store",
      });
      if (!response.ok) {
        const failure = await readFailure(response);
        setJoinError({
          groupId,
          error: { code: failure.code ?? "internal", currentGroupId: currentGroupId(failure.details) },
        });
        return;
      }
      announceGroupChange();
      router.push(`/groups/${encodeURIComponent(groupId)}`);
      router.refresh();
    } catch {
      setJoinError({ groupId, error: { code: "internal" } });
    } finally {
      setJoining(null);
    }
  }

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setLoadError(null);
    try {
      const response = await fetch(`/api/groups/lobby?cursor=${encodeURIComponent(nextCursor)}`, { cache: "no-store" });
      if (!response.ok) {
        const failure = await readFailure(response);
        setLoadError({ code: failure.code ?? "internal" });
        return;
      }
      const page = await response.json() as LobbyPage;
      setItems((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch {
      setLoadError({ code: "internal" });
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Card className="bg-ds-paper lg:col-span-2">
        <CardHeader className="flex items-start gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-ds-control bg-brand-soft text-brand-dark">
            <UsersRound className="size-6" aria-hidden />
          </span>
          <div>
            <h1 className="text-ds-display font-extrabold tracking-tight">{t("pageTitle")}</h1>
            <CardDescription>{t("description")}</CardDescription>
          </div>
        </CardHeader>
      </Card>
      <section className="min-w-0 lg:col-start-1 lg:row-start-2">
        <h2 className="text-ds-title font-bold">{t("lobby")}</h2>
        <p className="mb-4 text-sm text-ds-muted">{t("lobbyDescription")}</p>
        {!items.length && <EmptyState title={t("emptyTitle")} description={t("emptyDescription")} icon={<UsersRound className="size-6" />} />}
        <ul className="space-y-3">
          {items.map((group) => {
            const disabledLabel = group.locked ? t("locked") : group.memberCount >= group.capacity ? t("full") : null;
            return (
              <li key={group.id} className="min-w-0">
                <Card className="p-4 transition-colors hover:border-ds-control sm:p-5">
                  <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="wrap-anywhere text-lg font-bold">{group.name}</h3>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ds-muted">
                        <Badge variant="success">
                          {t("onlineCount", { count: group.onlineCount })}
                        </Badge>
                        <span>{t("roomMembers", { members: group.memberCount, capacity: group.capacity })}</span>
                        {group.goal && (
                          <span>{group.goal.target} {goalUnitLabel(group.goal.unit)}</span>
                        )}
                      </div>
                    </div>
                    <Button
                      variant={disabledLabel ? "secondary" : "primary"}
                      className="sm:min-w-28"
                      disabled={Boolean(disabledLabel)}
                      loading={joining === group.id}
                      onClick={() => void joinRoom(group.id)}
                    >
                      {disabledLabel ?? t("join")}
                    </Button>
                  </div>
                  {group.goal && (
                    <div className="mt-4 grid gap-2 rounded-ds-control bg-ds-paper p-3">
                      <div className="flex flex-wrap justify-between gap-x-2 text-ds-caption font-semibold text-ds-muted">
                        <span>{t("weeklyGoal")}</span>
                        <span className="tabular-nums">{group.progress}/{group.goal.target} {goalUnitLabel(group.goal.unit)}</span>
                      </div>
                      <Progress value={group.progress} max={group.goal.target} aria-label={t("progress")} />
                    </div>
                  )}
                  {joinError?.groupId === group.id && <ErrorAlert error={joinError.error} />}
                </Card>
              </li>
            );
          })}
        </ul>
        {loadError && <ErrorAlert error={loadError} />}
        {nextCursor && (
          <Button variant="outline" className="mt-4 w-full" onClick={() => void loadMore()} loading={loadingMore}>
            {t("showMore")}
          </Button>
        )}
      </section>
      <aside className="grid min-w-0 content-start gap-4 sm:grid-cols-2 lg:col-start-2 lg:row-start-2 lg:grid-cols-1">
        <InviteForm />
        <CreateForm />
      </aside>
    </div>
  );
}
