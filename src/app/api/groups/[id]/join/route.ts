import { requireUser, respond } from "@/server/api";
import { joinPublicStudyGroup } from "@/server/groups";

export const POST = (_req: Request, ctx: { params: Promise<{ id: string }> }) =>
  respond(async () => joinPublicStudyGroup(await requireUser(), (await ctx.params).id));
