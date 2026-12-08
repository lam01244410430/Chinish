import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { badRequest, forbidden } from "@/server/errors";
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
  previousRequest: z.uuid().optional(),
  previousReps: z.number().int().positive().optional(),
  downloadedAt: timestamp,
  snapshot: z.string().regex(/^[a-f0-9]{64}$/),
});

function snapshotProof(user: string, downloadedAt: Date) {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("Auth secret is required for offline review snapshots");
  return createHmac("sha256", secret).update(JSON.stringify(["offline-review", user, downloadedAt.toISOString()])).digest();
}

export const GET = () => respond(async () => {
  const user = await requireUser();
  const review = await getOfflineReview(user);
  const downloadedAt = new Date();
  return NextResponse.json({
    ...review, downloadedAt, snapshot: snapshotProof(user, downloadedAt).toString("hex"),
  }, { headers: { "Cache-Control": "private, no-store" } });
});

export const POST = (request: Request) => respond(async () => {
  if (!isAllowedOrigin(request.headers.get("origin"), process.env.AUTH_URL ?? process.env.NEXTAUTH_URL, request.url)) {
    throw forbidden("Untrusted origin");
  }
  const user = await requireUser();
  const event = body.parse(await request.json());
  if (event.account !== user) throw forbidden("Review belongs to a different account");
  if (!timingSafeEqual(Buffer.from(event.snapshot, "hex"), snapshotProof(user, event.downloadedAt))) {
    throw badRequest("Review snapshot could not be verified");
  }
  return syncOfflineRating(user, event);
});
