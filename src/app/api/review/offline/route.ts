import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { forbidden } from "@/server/errors";
import { isAllowedOrigin } from "@/server/origin";
import { getOfflineReview, syncOfflineRating } from "@/server/review";
import type { Rating } from "@/server/srs";

const timestamp = z.iso.datetime().transform((date) => new Date(date));
const body = z.object({
  account: z.string().min(1).max(100),
  requestId: z.uuid(),
  cardId: z.string().min(1).max(100),
  rating: z.number().int().min(1).max(4).transform((grade) => grade as Rating),
  reviewedAt: timestamp,
  previousReview: timestamp.nullable(),
  previousDue: timestamp,
});

export const GET = () => respond(async () =>
  NextResponse.json(await getOfflineReview(await requireUser()), { headers: { "Cache-Control": "private, no-store" } }),
);

export const POST = (request: Request) => respond(async () => {
  if (!isAllowedOrigin(request.headers.get("origin"), process.env.AUTH_URL ?? process.env.NEXTAUTH_URL, request.url)) {
    throw forbidden("Untrusted origin");
  }
  const user = await requireUser();
  const event = body.parse(await request.json());
  if (event.account !== user) throw forbidden("Review belongs to a different account");
  return syncOfflineRating(user, event);
});
