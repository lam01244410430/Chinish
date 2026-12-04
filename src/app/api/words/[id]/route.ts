import { respond } from "@/server/api";
import { currentUserId } from "@/server/auth";
import { getWord } from "@/server/words";

export const GET = (_req: Request, ctx: { params: Promise<{ id: string }> }) =>
  respond(async () => getWord((await ctx.params).id, await currentUserId()));
