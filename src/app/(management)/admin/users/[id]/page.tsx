import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin-page";
import { getAdminUser, userFilters } from "@/server/admin-users";
import { AccountControls } from "@/components/admin/users/account-controls";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/admin/ui/table";

export default async function AdminUserPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const path = `/admin/users/${encodeURIComponent(id)}`;
  await requireAdminPage("users", path);
  const { page } = userFilters.parse(await searchParams);
  const [t, f, user] = await Promise.all([getTranslations(), getFormatter(), getAdminUser(id, page)]);
  if (!user) notFound();
  const d = (date: Date) => f.dateTime(date, { dateStyle: "medium", timeZone: "UTC" });
  const identity = [
    [t("admin.users.email"), user.email],
    [t("admin.users.joined"), d(user.createdAt)],
    [t("admin.language"), ["vi", "en", "zh"].includes(user.locale) ? t(`admin.localeNames.${user.locale}`) : user.locale],
    [t("admin.users.leaderboard"), t(user.showOnLeaderboard ? "admin.users.visible" : "admin.users.private")],
    [t("admin.users.effectiveRole"), user.status === "ACTIVE" ? t(`admin.users.roles.${user.effectiveRole}`) : t("admin.users.noAccess")],
  ];
  const metrics = {
    xp: user.progress.xp, streak: user.progress.streak, longestStreak: user.progress.longestStreak,
    reviewCards: user._count.reviewCards, reviewLogs: user._count.reviewLogs, reviewsDue: user.progress.reviewsDue,
    examAttempts: user._count.examAttempts, submittedExams: user.submittedExams,
    lessonAttempts: user._count.attempts, completedLessons: user.completedLessons,
  };
  return (
    <div className="min-w-0 space-y-5">
      <Button asChild variant="ghost"><Link href="/admin/users">{t("admin.users.back")}</Link></Button>
      <header className="flex items-center gap-4">
        {user.image && <img src={user.image} alt="" referrerPolicy="no-referrer" className="size-12 shrink-0 rounded-full object-cover" />}
        <div className="min-w-0 space-y-1">
          <h1 className="wrap-anywhere text-3xl font-semibold tracking-tight">{user.name || user.email}</h1>
          <Badge variant={user.status === "ACTIVE" ? "outline" : "destructive"}>{t(`admin.users.states.${user.status}`)}</Badge>
        </div>
      </header>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t("admin.users.profile")}</CardTitle></CardHeader>
          <CardContent>
            <dl className="space-y-2">
              {identity.map(([label, value]) => <div key={label} className="grid gap-x-3 gap-y-1 text-sm sm:grid-cols-2">
                <dt className="text-muted-foreground">{label}</dt><dd className="wrap-anywhere font-medium">{value}</dd>
              </div>)}
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("admin.users.controls")}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {user.status === "ACTIVE" && user.role !== user.effectiveRole && <p className="text-sm text-muted-foreground">{t("admin.users.envGrant")}</p>}
            <AccountControls id={id} role={user.role} status={user.status} />
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader><CardTitle>{t("admin.users.progress")}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {Object.entries(metrics).map(([metric, value]) => <div key={metric} className="rounded-md border p-3">
              <dt className="text-sm text-muted-foreground">{t(`admin.users.metrics.${metric}`)}</dt>
              <dd className="text-xl font-semibold tabular-nums">{f.number(value)}</dd>
            </div>)}
          </dl>
          {user.progress.levels.length > 0 && <ul className="flex flex-wrap gap-2">
            {user.progress.levels.map(({ level, lessonsDone, lessonsTotal }) => <li key={level}><Badge variant="secondary">
              {t("admin.users.level", { level, done: lessonsDone, total: lessonsTotal })}
            </Badge></li>)}
          </ul>}
        </CardContent>
      </Card>
      <Card id="contributions">
        <CardHeader><CardTitle>{t("admin.users.contributions", { count: user._count.contributions })}</CardTitle></CardHeader>
        <CardContent>
          {user.contributions.length === 0 ? <p className="text-sm text-muted-foreground">{t("moderation.emptyQueue")}</p> :
            <Table aria-label={t("admin.users.contributions", { count: user._count.contributions })}>
              <TableHeader><TableRow>
                {["word", "kind", "content", "status", "submitted"].map((key) => <TableHead key={key} scope="col">{t(`admin.community.${key}`)}</TableHead>)}
              </TableRow></TableHeader>
              <TableBody>{user.contributions.map((item) => <TableRow key={item.id}>
                <TableCell><Link href={`/dictionary/${item.word.id}`} className="text-primary underline">{item.word.simplified}</Link></TableCell>
                <TableCell>{t(`moderation.kinds.${item.kind}`)}</TableCell>
                <TableCell className="min-w-44 max-w-md whitespace-pre-wrap wrap-anywhere">{item.body}</TableCell>
                <TableCell><Badge variant="secondary">{t(`admin.community.states.${item.status}`)}</Badge></TableCell>
                <TableCell>{d(item.createdAt)}</TableCell>
              </TableRow>)}</TableBody>
            </Table>}
          {(page > 1 || user.hasNext) && <nav aria-label={t("admin.users.contributionPagination")} className="mt-3 flex justify-end gap-2">
            {page > 1 && <Button asChild variant="outline"><Link href={`${path}?page=${page - 1}#contributions`}>{t("admin.audit.previous")}</Link></Button>}
            {user.hasNext && <Button asChild variant="outline"><Link href={`${path}?page=${page + 1}#contributions`}>{t("admin.audit.next")}</Link></Button>}
          </nav>}
        </CardContent>
      </Card>
    </div>
  );
}
