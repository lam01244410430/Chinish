import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LessonPlayer } from "@/components/lesson-player";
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
    <div className="flex flex-col items-center gap-4 py-24 text-center" role="alert" data-testid={loadFailed ? undefined : "lesson-resume-stale"}>
      <p className="font-bold">{t(loadFailed ? "loadError" : "homeResumeStale")}</p>
      <div className="flex gap-3">
        {loadFailed && <a href={href} className="btn btn-primary">{tc("retry")}</a>}
        <Link href="/learn" className="btn btn-ghost">{t("backToPath")}</Link>
      </div>
    </div>
  );
}
