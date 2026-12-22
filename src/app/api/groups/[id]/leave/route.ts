import { NextResponse } from "next/server";
import { requireUser, respond } from "@/server/api";
import { leaveGroup, leaveGroupInputSchema } from "@/server/groups/membership";
import { checkMutationOrigin } from "@/server/groups/request";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    checkMutationOrigin(request);
    const userId = await requireUser();
    const { id } = await params;
    const rawBody = await request.text();
    const input = leaveGroupInputSchema.parse(rawBody ? JSON.parse(rawBody) : {});
    return NextResponse.json(await leaveGroup(userId, id, input), { headers: NO_STORE });
  });
