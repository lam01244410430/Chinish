import { ExamRoom } from "@/components/exam-room";
import { OfficialRoom } from "@/components/official-room";
import { requireUserPage } from "@/lib/session";
import { db } from "@/server/db";

export default async function ExamAttemptPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  const userId = await requireUserPage(`/exam/${attemptId}`);
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  const attempt = await db.examAttempt.findFirst({ where: { id: attemptId, userId }, select: { origin: true } });
  if (attempt?.origin === "official") return <OfficialRoom attemptId={attemptId} candidate={user?.email ?? ""} />;
  return <ExamRoom attemptId={attemptId} candidate={user?.email ?? ""} />;
}
