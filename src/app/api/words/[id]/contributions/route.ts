import { NextResponse } from "next/server";
import { listApprovedContributions, submitContribution } from "@/server/contributions";
import { respond, requireUser } from "@/server/api";
import { badRequest, notFound } from "@/server/errors";
import { db } from "@/server/db";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

/** Trusted app origin for browser Origin checks. Set via AUTH_URL (or
 *  NEXTAUTH_URL); when unset, only same-origin requests without an Origin
 *  header are accepted. */
function trustedOrigin(): string | null {
  const raw = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL;
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

function checkOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const trusted = trustedOrigin();
  let parsed: string | null = null;
  try {
    parsed = new URL(origin).origin;
  } catch {
    throw badRequest("Unexpected request origin");
  }
  if (!trusted || parsed !== trusted) {
    throw badRequest("Unexpected request origin");
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cursor = new URL(request.url).searchParams.get("cursor") ?? undefined;
  return respond(async () => {
    const word = await db.word.findUnique({ where: { id }, select: { id: true } });
    if (!word) throw notFound("Word");
    const result = await listApprovedContributions(id, cursor);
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
