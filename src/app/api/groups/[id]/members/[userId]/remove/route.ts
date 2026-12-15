import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { removeMember } from "@/server/groups/membership";
import { checkMutationOrigin } from "@/server/groups/request";

const body = z.object({ block: z.boolean().optional() }).strict();
const NO_STORE = { "Cache-Control": "private, no-store" } as const;
type Context = { params: Promise<{ id: string; userId: string }> };

export const POST = (request: Request, { params }: Context) =>
  respond(async () => {
    checkMutationOrigin(request);
    const actorId = await requireUser();
    const { id, userId } = await params;
    const requestText = await request.text();
    const input = body.parse(requestText ? JSON.parse(requestText) : {});
    return NextResponse.json(await removeMember(actorId, id, userId, input), { headers: NO_STORE });
  });
