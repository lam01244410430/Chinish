import { requireUser, respond } from "@/server/api";
import { getExam } from "@/server/exams";

export const GET = (_req: Request, ctx: { params: Promise<{ id: string }> }) =>
  respond(async () => getExam(await requireUser(), (await ctx.params).id));
