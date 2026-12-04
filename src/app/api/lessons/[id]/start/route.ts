import { requireUser, respond } from "@/server/api";
import { startLesson } from "@/server/lessons";

export const POST = (_req: Request, ctx: { params: Promise<{ id: string }> }) =>
  respond(async () => startLesson(await requireUser(), (await ctx.params).id));
