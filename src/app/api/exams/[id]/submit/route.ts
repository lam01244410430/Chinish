import { requireUser, respond } from "@/server/api";
import { submitExam } from "@/server/exams";

export const POST = (_req: Request, ctx: { params: Promise<{ id: string }> }) =>
  respond(async () => submitExam(await requireUser(), (await ctx.params).id));
