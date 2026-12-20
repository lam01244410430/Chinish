import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LessonPlayer } from "@/components/lesson-player";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { requireUserPage } from "@/lib/session";
import { db } from "@/server/db";
import { getHomeLessonAttempt } from "@/server/lessons";

export default async function LessonPage({ params, searchParams }: {
  params: Promise<{ lessonId: string }>;
  searchParams: Promise<{ attempt?: string | string[] }>;
}) {
  const [{ lessonId }, { attempt }] = await Promise.all([params, searchParams]);
  const path = `/learn/lesson/${encodeURIComponent(lessonId)}`;
  const href = attempt === undefined ? path : `${path}?attempt=${encodeURIComponent(typeof attempt === "string" ? attempt : "")}`;
  const userId = await requireUserPage(href);
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { motionOff: true, motionPreferenceSet: true } });
  const motionOff = user.motionPreferenceSet && user.motionOff;
  if (attempt === undefined) return <LessonPlayer key={`${userId}:${lessonId}`} lessonId={lessonId} userId={userId} motionOff={motionOff} />;

  let loadFailed = false;
  const restore = typeof attempt === "string" && attempt.length <= 128 && attempt
    ? await getHomeLessonAttempt(userId, lessonId, attempt).catch(() => { loadFailed = true; return null; })
    : null;
  if (restore) return <LessonPlayer key={`${userId}:${lessonId}:${restore.attemptId}`} lessonId={lessonId} userId={userId} motionOff={motionOff} restore={restore} />;
  const t = await getTranslations("lesson");
  const tc = await getTranslations("common");
  return (
    <div className="mx-auto max-w-xl" role="alert" data-testid={loadFailed ? undefined : "lesson-resume-stale"}>
      <EmptyState title={t(loadFailed ? "loadError" : "homeResumeStale")} icon={<CircleAlert aria-hidden />} action={<div className="flex flex-wrap justify-center gap-2">
        {loadFailed && <Button asChild><a href={href}>{tc("retry")}</a></Button>}
        <Button asChild variant="outline"><Link href="/learn">{t("backToPath")}</Link></Button>
      </div>} />
    </div>
  );
}
