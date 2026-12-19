import { requireUser, respond } from "@/server/api";
import { leaveStudyGroup } from "@/server/groups";

export const POST = (_req: Request, ctx: { params: Promise<{ id: string }> }) =>
  respond(async () => leaveStudyGroup(await requireUser(), (await ctx.params).id));
