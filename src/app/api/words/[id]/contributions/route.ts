import { NextResponse } from "next/server";
import { getLocale } from "next-intl/server";
import { listApprovedContributions, submitContribution } from "@/server/contributions";
import { respond, requireUser } from "@/server/api";
import { badRequest, notFound } from "@/server/errors";
import { isAllowedOrigin } from "@/server/origin";
import { db } from "@/server/db";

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
  const cursor = new URL(request.url).searchParams.get("cursor") ?? undefined;
  const locale = await getLocale();
  return respond(async () => {
    const word = await db.word.findUnique({ where: { id }, select: { id: true } });
    if (!word) throw notFound("Word");
    const result = await listApprovedContributions(id, locale, cursor);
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
    const result = await submitContribution(id, userId, body);
    return NextResponse.json(
      { id: result.id, status: result.status },
      { status: result.replay ? 200 : 201, headers: NO_STORE },
    );
  });
}
