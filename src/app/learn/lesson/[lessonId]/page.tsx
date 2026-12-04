import { LessonPlayer } from "@/components/lesson-player";
import { requireUserPage } from "@/lib/session";

export default async function LessonPage({ params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  await requireUserPage(`/learn/lesson/${lessonId}`);
  return <LessonPlayer lessonId={lessonId} />;
}
