import { NextResponse } from "next/server";
import { requireUser, respond } from "@/server/api";
import { leaveGroup } from "@/server/groups/membership";
import { checkMutationOrigin } from "@/server/groups/request";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    checkMutationOrigin(request);
    const userId = await requireUser();
    const { id } = await params;
    return NextResponse.json(await leaveGroup(userId, id), { headers: NO_STORE });
  });
