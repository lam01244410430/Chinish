"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";

type GoalUnit = "MINUTES" | "LESSONS" | "WORDS";
type GroupCard = {
  id: string;
  name: string;
  memberCount: number;
  capacity: number;
  goal: { unit: GoalUnit; target: number } | null;
  locked: boolean;
  onlineCount: number;
};
type LobbyPage = { items: GroupCard[]; nextCursor: string | null };
type ApiFailure = { code?: string; details?: unknown };
type InlineError = { code: string; currentGroupId?: string } | null;

const defaultTargets: Record<GoalUnit, number> = { MINUTES: 300, LESSONS: 20, WORDS: 100 };

async function readFailure(response: Response): Promise<ApiFailure> {
  const body = await response.json().catch(() => null);
  return body?.error && typeof body.error === "object" ? body.error as ApiFailure : {};
}

function getCurrentGroupId(details: unknown): string | undefined {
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
        setError({ code: failure.code ?? "internal", currentGroupId: getCurrentGroupId(failure.details) });
        return;
      }
      const member = await response.json() as { groupId: string };
      router.push(`/groups/${encodeURIComponent(member.groupId)}`);
      router.refresh();
    } catch {
      setError({ code: "internal" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card min-w-0 p-4 sm:p-5">
      <h2 className="mb-3 text-lg font-bold">{t("inviteTitle")}</h2>
      <form onSubmit={submit}>
        <label htmlFor="group-invite-code" className="mb-1 block text-sm font-semibold">{t("inviteTitle")}</label>
        <input
          id="group-invite-code"
          className="input min-h-11 uppercase tracking-[0.2em]"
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
        <button type="submit" className="btn btn-primary mt-3 min-h-11 w-full" disabled={busy || code.trim().length !== 6}>
          {t("inviteSubmit")}
        </button>
        <ErrorAlert error={error} />
      </form>
    </section>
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
        setError({ code: failure.code ?? "internal", currentGroupId: getCurrentGroupId(failure.details) });
        return;
      }
      const result = await response.json() as { group: { id: string }; inviteCode: string };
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
    <section className="card min-w-0 p-4 sm:p-5">
      <h2 className="mb-3 text-lg font-bold">{t("createTitle")}</h2>
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label htmlFor="group-name" className="mb-1 block text-sm font-semibold">{t("name")}</label>
          <input
            id="group-name"
            className="input min-h-11"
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
                className={`flex min-h-11 cursor-pointer items-center justify-center rounded-xl border px-3 text-sm font-semibold ${
                  visibility === value ? "border-brand bg-brand-soft text-brand-dark" : "border-line bg-white"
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
            <select
              id="group-goal-unit"
              className="input min-h-11 px-2"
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
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="group-goal-target" className="mb-1 block text-sm font-semibold">{t("goalTarget")}</label>
            <input
              id="group-goal-target"
              className="input min-h-11 px-2"
              type="number"
              min={1}
              max={100_000}
              value={goalTarget}
              onChange={(event) => setGoalTarget(Number(event.target.value))}
              required
            />
          </div>
        </div>
        <button type="submit" className="btn btn-primary min-h-11 w-full" disabled={busy || name.trim().length < 2}>
          {t("create")}
        </button>
        <ErrorAlert error={error} />
      </form>
    </section>
  );
}

export function GroupLobby({ initialLobby }: { initialLobby: LobbyPage }) {
  const t = useTranslations("groups");
  const router = useRouter();
  const unitLabel = (unit: GoalUnit) => {
    switch (unit) {
      case "MINUTES": return t("goalUnits.MINUTES");
      case "LESSONS": return t("goalUnits.LESSONS");
      case "WORDS": return t("goalUnits.WORDS");
    }
  };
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
          error: { code: failure.code ?? "internal", currentGroupId: getCurrentGroupId(failure.details) },
        });
        return;
      }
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

  const sideCards = <><InviteForm /><CreateForm /></>;
  if (!items.length) {
    return (
      <div className="mx-auto w-full max-w-3xl">
        <h1 className="mb-4 text-2xl font-extrabold">{t("pageTitle")}</h1>
        <div className="grid gap-5 sm:grid-cols-2">{sideCards}</div>
      </div>
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <aside className="order-1 flex min-w-0 flex-col gap-5 lg:order-2">{sideCards}</aside>
      <section className="order-2 min-w-0 lg:order-1">
        <h1 className="mb-4 text-2xl font-extrabold">{t("lobby")}</h1>
        <ul className="space-y-3">
          {items.map((group) => {
            const disabledLabel = group.locked ? t("locked") : group.memberCount >= group.capacity ? t("full") : null;
            return (
              <li key={group.id} className="card min-w-0 p-4 sm:p-5">
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <h2 className="break-words text-lg font-bold">{group.name}</h2>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-jade" aria-hidden />
                        {t("onlineCount", { count: group.onlineCount })}
                      </span>
                      <span>{t("roomMembers", { members: group.memberCount, capacity: group.capacity })}</span>
                      {group.goal && (
                        <span>{group.goal.target} {unitLabel(group.goal.unit)}</span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`btn min-h-11 shrink-0 sm:min-w-28 ${disabledLabel ? "btn-ghost" : "btn-primary"}`}
                    disabled={Boolean(disabledLabel) || joining === group.id}
                    onClick={() => void joinRoom(group.id)}
                  >
                    {disabledLabel ?? t("join")}
                  </button>
                </div>
                {joinError?.groupId === group.id && <ErrorAlert error={joinError.error} />}
              </li>
            );
          })}
        </ul>
        {loadError && <ErrorAlert error={loadError} />}
        {nextCursor && (
          <button type="button" className="btn btn-ghost mt-4 min-h-11 w-full" onClick={() => void loadMore()} disabled={loadingMore}>
            {t("showMore")}
          </button>
        )}
      </section>
    </div>
  );
}
