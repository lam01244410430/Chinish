import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireUser, respond } from "@/server/api";
import { getQueue, REVIEW_SESSION_COOKIE } from "@/server/review";

export const GET = () => respond(async () => {
  const response = NextResponse.json(await getQueue(await requireUser()));
  response.cookies.set(REVIEW_SESSION_COOKIE, randomUUID(), {
    httpOnly: true,
    sameSite: "lax",
    path: "/api/review",
  });
  return response;
});
