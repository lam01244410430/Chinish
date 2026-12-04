import { ExamRoom } from "@/components/exam-room";
import { requireUserPage } from "@/lib/session";
import { db } from "@/server/db";

export default async function ExamAttemptPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  const userId = await requireUserPage(`/exam/${attemptId}`);
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  return <ExamRoom attemptId={attemptId} candidate={user?.email ?? ""} />;
}
