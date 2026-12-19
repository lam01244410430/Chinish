import { NextResponse } from "next/server";
import { requireUser, respond } from "@/server/api";
import { createGroup, createGroupInputSchema } from "@/server/groups/membership";
import { checkMutationOrigin } from "@/server/groups/request";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export const POST = (request: Request) =>
  respond(async () => {
    checkMutationOrigin(request);
    const userId = await requireUser();
    const input = createGroupInputSchema.parse(await request.json());
    const result = await createGroup(userId, input);
    return NextResponse.json(result, { status: 201, headers: NO_STORE });
  });
