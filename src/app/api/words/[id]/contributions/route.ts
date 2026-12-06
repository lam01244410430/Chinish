import { NextResponse } from "next/server";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { listApprovedContributions, reactToContribution, submitContribution } from "@/server/contributions";
import { respond, requireUser } from "@/server/api";
import { badRequest, notFound } from "@/server/errors";
import { isAllowedOrigin } from "@/server/origin";
import { db } from "@/server/db";
import { currentUserId } from "@/server/auth";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

function checkOrigin(request: Request): void {
  // Trusted origin: AUTH_URL (or NEXTAUTH_URL) when set, otherwise the
  // request's own origin — see src/server/origin.ts.
  if (!isAllowedOrigin(request.headers.get("origin"), process.env.AUTH_URL ?? process.env.NEXTAUTH_URL, request.url)) {
    throw badRequest("Unexpected request origin");
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const search = new URL(request.url).searchParams;
  const cursor = search.get("cursor") ?? undefined;
  const parentId = search.get("parentId") ?? undefined;
  const locale = await getLocale();
  return respond(async () => {
    const word = await db.word.findUnique({ where: { id }, select: { id: true } });
    if (!word) throw notFound("Word");
    const result = await listApprovedContributions(id, locale, { cursor, parentId, viewerId: await currentUserId() });
    return NextResponse.json(result, { headers: NO_STORE });
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return respond(async () => {
    checkOrigin(request);
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.startsWith("application/json")) throw badRequest("Expected application/json");
    const userId = await requireUser();
    const body = await request.json();
    const word = await db.word.findUnique({ where: { id }, select: { id: true } });
    if (!word) throw notFound("Word");
    const result = await submitContribution(id, userId, body, await getLocale());
    return NextResponse.json(
      { id: result.id, status: result.status },
      { status: result.replay ? 200 : 201, headers: NO_STORE },
    );
  });
}

const reactionPayloadSchema = z.object({
  contributionId: z.string().min(1).max(64),
  reaction: z.enum(["LIKE", "DISLIKE"]).nullable(),
}).strict();

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return respond(async () => {
    checkOrigin(request);
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.startsWith("application/json")) throw badRequest("Expected application/json");
    const userId = await requireUser();
    const body = await request.json().catch(() => null);
    const parsed = reactionPayloadSchema.safeParse(body);
    if (!parsed.success) throw badRequest("Invalid contribution reaction");
    const locale = await getLocale();
    const result = await reactToContribution(id, userId, locale, parsed.data.contributionId, parsed.data.reaction);
    return NextResponse.json(result, { headers: NO_STORE });
  });
}
