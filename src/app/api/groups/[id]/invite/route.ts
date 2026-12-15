import { NextResponse } from "next/server";
import { requireUser, respond } from "@/server/api";
import { revokeInvites, rotateInvite } from "@/server/groups/membership";
import { checkMutationOrigin } from "@/server/groups/request";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    checkMutationOrigin(request);
    const userId = await requireUser();
    const { id } = await params;
    return NextResponse.json(await rotateInvite(userId, id), { headers: NO_STORE });
  });

export const DELETE = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    checkMutationOrigin(request);
    const userId = await requireUser();
    const { id } = await params;
    return NextResponse.json(await revokeInvites(userId, id), { headers: NO_STORE });
  });
