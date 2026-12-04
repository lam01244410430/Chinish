import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { rateCard } from "@/server/review";
import type { Rating } from "@/server/srs";

const body = z.object({ rating: z.number().int().min(1).max(4) });

export const POST = (req: Request, ctx: { params: Promise<{ cardId: string }> }) =>
  respond(async () => {
    const userId = await requireUser();
    return rateCard(userId, (await ctx.params).cardId, body.parse(await req.json()).rating as Rating);
  });
