import { Clock, Crown, Flame, Users } from "lucide-react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { CopyInviteButton, GroupMembershipActions } from "@/components/group-detail-actions";
import { JoinGroupButton } from "@/components/group-forms";
import { GroupLiveRefresh } from "@/components/group-live-refresh";
import { requireUserPage } from "@/lib/session";
import { getStudyGroupDetail } from "@/server/groups";

export default async function StudyGroupDetailPage({ params, searchParams }: {
  params: Promise<{ groupId: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const { groupId } = await params;
  const { created } = await searchParams;
  const userId = await requireUserPage(`/groups/${groupId}`);
  const [t, format, group] = await Promise.all([
    getTranslations("groups"),
    getFormatter(),
    getStudyGroupDetail(userId, groupId),
  ]);
  const pct = Math.min(100, Math.round((group.weeklyMinutes / group.weeklyGoalMinutes) * 100));
  const studyingCount = group.members.filter((member) => member.presence === "studying").length;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5" data-testid="group-detail-page">
      <GroupLiveRefresh />
      {created && (
        <p className="rounded-2xl border border-jade/30 bg-jade-soft px-4 py-3 text-sm font-semibold text-jade-dark" role="status">
          {t("createdNotice")}
        </p>
      )}
      <section className="card overflow-hidden">
        <div className="border-b border-line bg-gradient-to-r from-brand-soft via-white to-jade-soft p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="break-words text-2xl font-extrabold">{group.name}</h1>
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold text-muted">
                <span className="inline-flex items-center gap-1"><Users size={16} aria-hidden />{t("membersCount", { count: group.memberCount, max: group.maxMembers })}</span>
                <span className="inline-flex items-center gap-1"><Clock size={16} aria-hidden />{t("goalValue", { minutes: format.number(group.weeklyGoalMinutes) })}</span>
                <span className="inline-flex items-center gap-1 text-orange-500"><Flame size={16} aria-hidden />{t("studyingCount", { count: studyingCount })}</span>
              </p>
            </div>
            {group.isMember && (
              <div className="flex items-center gap-2 rounded-2xl border border-line bg-white px-3 py-2">
                <span className="text-xs font-semibold text-muted">{t("inviteCode")}</span>
                <code className="font-extrabold tracking-[0.2em]" data-testid="group-invite-code">{group.inviteCode}</code>
                <CopyInviteButton code={group.inviteCode} />
              </div>
            )}
          </div>
          <div className="mt-5">
            <div className="mb-2 flex justify-between text-sm font-bold">
              <span>{t("weeklyMinutes")}</span>
              <span className="tabular-nums" data-testid="group-weekly-minutes">{format.number(group.weeklyMinutes)} / {format.number(group.weeklyGoalMinutes)}</span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-white/80" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("weeklyMinutes")}>
              <div className="h-full rounded-full bg-jade transition-all" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-2 text-xs text-muted">{t("weekResetNote")}</p>
          </div>
        </div>

        <div className="p-5">
          {!group.isMember ? (
            <div className="mb-5 rounded-2xl bg-paper p-4 text-center">
              <p className="mb-3 text-sm font-semibold text-muted">{t("previewNotice")}</p>
              {group.memberCount < group.maxMembers ? <JoinGroupButton groupId={group.id} /> : <p className="text-sm font-bold text-brand">{t("errors.group_full")}</p>}
            </div>
          ) : null}

          <h2 className="mb-3 font-extrabold">{t("membersTitle")}</h2>
          <ol className="divide-y divide-line" data-testid="group-member-list">
            {group.members.map((member, index) => (
              <li key={member.userId} className="flex flex-wrap items-center gap-3 py-3">
                <span className="w-6 text-sm font-bold text-muted">{index + 1}</span>
                <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-soft font-extrabold text-brand" aria-hidden>
                  {member.name.trim()[0]?.toUpperCase() ?? "友"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex min-w-0 items-center gap-1 font-bold">
                    <span className="truncate">{member.name}</span>
                    {member.role === "OWNER" && <Crown size={15} className="shrink-0 text-gold" aria-label={t("owner")} />}
                  </p>
                  <p className="text-xs font-semibold text-muted">
                    {member.presence === "studying" ? t("studyingNow") : member.presence === "recent" ? t("recentlyActive") : t("sessions", { count: member.sessions })}
                  </p>
                </div>
                <p className="tabular-nums text-sm font-extrabold">{format.number(member.weeklyMinutes)} {t("minutesUnit")}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="card flex flex-col gap-4 p-5">
        <div className="flex flex-wrap gap-2">
          <Link href="/learn" className="btn btn-primary min-h-11">{t("learnNow")}</Link>
          <Link href="/review" className="btn btn-jade min-h-11">{t("reviewNow")}</Link>
          <Link href="/exam" className="btn btn-ghost min-h-11">{t("examNow")}</Link>
        </div>
        {group.isMember && (
          <GroupMembershipActions
            groupId={group.id}
            ownRole={group.ownRole}
            members={group.ownRole === "OWNER" ? group.members.map(({ userId: id, name, role }) => ({ userId: id, name, role })) : []}
          />
        )}
      </section>
    </div>
  );
}
