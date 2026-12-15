import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { rateCard, REVIEW_SESSION_COOKIE } from "@/server/review";
import type { Rating } from "@/server/srs";

const uuid = z.uuid();
const body = z.object({ rating: z.number().int().min(1).max(4), requestId: uuid.optional() });

export const POST = (req: NextRequest, ctx: { params: Promise<{ cardId: string }> }) =>
  respond(async () => {
    const userId = await requireUser();
    const { rating, requestId } = body.parse(await req.json());
    const session = uuid.safeParse(req.cookies.get(REVIEW_SESSION_COOKIE)?.value);
    return rateCard(userId, (await ctx.params).cardId, rating as Rating, new Date(), {
      requestId, sessionId: session.data,
    });
  });
