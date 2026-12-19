import { Flame, Users } from "lucide-react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { GroupCreateForm, GroupJoinCodeForm, JoinGroupButton } from "@/components/group-forms";
import { requireUserPage } from "@/lib/session";
import { listStudyGroups, type StudyGroupCardData } from "@/server/groups";

function GroupCard({ card, visibilityLabel, viewLabel, membersLabel, studyingLabel, minutesLabel }: {
  card: StudyGroupCardData;
  visibilityLabel: string;
  viewLabel: string;
  membersLabel: string;
  studyingLabel: string;
  minutesLabel: string;
}) {
  const pct = Math.min(100, Math.round((card.weeklyMinutes / card.weeklyGoalMinutes) * 100));
  return (
    <article className="card flex min-h-44 flex-col gap-3 p-4" data-testid="group-card" data-group-id={card.id}>
      <div className="flex items-start gap-3">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-soft text-lg font-extrabold text-brand" aria-hidden>
          {card.name.trim()[0]?.toUpperCase() ?? "群"}
        </div>
        <div className="min-w-0 flex-1">
          <Link href={`/groups/${card.id}`} prefetch={false} className="block truncate font-extrabold hover:text-brand focus-visible:outline-2 focus-visible:outline-brand">
            {card.name}
          </Link>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs font-semibold text-muted">
            <span className="inline-flex items-center gap-1"><Users size={13} aria-hidden />{card.memberCount}/{card.maxMembers} {membersLabel}</span>
            <span className="inline-flex items-center gap-1 text-orange-500"><Flame size={13} aria-hidden />{card.activeUsers} {studyingLabel}</span>
          </p>
        </div>
        <span className={`rounded-full px-2 py-1 text-[11px] font-bold ${card.isPublic ? "bg-jade-soft text-jade-dark" : "bg-paper text-muted"}`}>
          {visibilityLabel}
        </span>
      </div>
      <div>
        <div className="mb-1 flex justify-between text-xs font-semibold text-muted">
          <span>{minutesLabel}</span>
          <span className="tabular-nums">{card.weeklyMinutes}/{card.weeklyGoalMinutes}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-paper" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={minutesLabel}>
          <div className="h-full rounded-full bg-jade" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="mt-auto flex items-center justify-between gap-2">
        <Link href={`/groups/${card.id}`} prefetch={false} className="btn btn-ghost min-h-11 px-3 py-1.5 text-xs">{viewLabel}</Link>
        {!card.role && card.memberCount < card.maxMembers ? <JoinGroupButton groupId={card.id} /> : null}
      </div>
    </article>
  );
}

export default async function GroupsPage() {
  const userId = await requireUserPage("/groups");
  const [t, format, hall] = await Promise.all([
    getTranslations("groups"),
    getFormatter(),
    listStudyGroups(userId),
  ]);
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5" data-testid="groups-page">
      <section>
        <h1 className="text-3xl font-extrabold tracking-tight">{t("title")}</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">{t("description")}</p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5" aria-labelledby="create-group-title">
          <h2 id="create-group-title" className="mb-4 font-extrabold">{t("createTitle")}</h2>
          <GroupCreateForm />
        </section>
        <section className="card p-5" aria-labelledby="join-group-title">
          <h2 id="join-group-title" className="mb-4 font-extrabold">{t("joinTitle")}</h2>
          <GroupJoinCodeForm />
        </section>
      </div>

      <section className="card p-4 sm:p-5" aria-labelledby="group-hall-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <h2 id="group-hall-title" className="flex items-center gap-2 font-extrabold"><Users size={19} aria-hidden />{t("hall")}</h2>
          <p className="text-sm font-bold text-brand" data-testid="group-hall-stats">
            {t("hallStats", { groups: hall.activeGroups, learners: hall.activeLearners })}
          </p>
        </div>
        {hall.cards.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="group-hall-grid">
            {hall.cards.map((card) => (
              <GroupCard
                key={card.id}
                card={card}
                visibilityLabel={card.isPublic ? t("public") : t("private")}
                viewLabel={t("view")}
                membersLabel={t("members")}
                studyingLabel={t("studyingNow")}
                minutesLabel={t("weeklyMinutes")}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-xl bg-paper p-5 text-center text-sm text-muted">{t("emptyHall")}</p>
        )}
        <p className="mt-4 text-xs text-muted">{t("trackingNote", { count: format.number(30) })}</p>
      </section>
    </div>
  );
}
