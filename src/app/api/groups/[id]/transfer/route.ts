import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { transferStudyGroupOwnership } from "@/server/groups";

const body = z.strictObject({ userId: z.string().min(1).max(128) });

export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  respond(async () => transferStudyGroupOwnership(await requireUser(), (await ctx.params).id, body.parse(await req.json()).userId));
