import { requireUser, respond } from "@/server/api";
import { deleteStudyGroup } from "@/server/groups";

export const DELETE = (_req: Request, ctx: { params: Promise<{ id: string }> }) =>
  respond(async () => deleteStudyGroup(await requireUser(), (await ctx.params).id));
