import { requireUser, respond } from "@/server/api";
import { getLessonAttemptStatus } from "@/server/lessons";

export const GET = (_req: Request, ctx: { params: Promise<{ id: string; attemptId: string }> }) =>
  respond(async () => {
    const userId = await requireUser();
    const { id, attemptId } = await ctx.params;
    return getLessonAttemptStatus(userId, id, attemptId);
  });
