import { NextResponse } from "next/server";
import { requireUser, respond } from "@/server/api";
import { unblock } from "@/server/groups/membership";
import { checkMutationOrigin } from "@/server/groups/request";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export const DELETE = (request: Request, { params }: { params: Promise<{ id: string; userId: string }> }) =>
  respond(async () => {
    checkMutationOrigin(request);
    const actorId = await requireUser();
    const { id, userId } = await params;
    return NextResponse.json(await unblock(actorId, id, userId), { headers: NO_STORE });
  });
