import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { transferOwner } from "@/server/groups/membership";
import { checkMutationOrigin } from "@/server/groups/request";

const body = z.object({ userId: z.string().min(1).max(64) }).strict();
const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    checkMutationOrigin(request);
    const userId = await requireUser();
    const { id } = await params;
    const input = body.parse(await request.json());
    return NextResponse.json(await transferOwner(userId, id, input.userId), { headers: NO_STORE });
  });
