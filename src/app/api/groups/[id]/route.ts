import { NextResponse } from "next/server";
import { requireUser, respond } from "@/server/api";
import { getGroup } from "@/server/groups/access";
import { deleteGroup, updateGroup, updateGroupInputSchema } from "@/server/groups/membership";
import { checkMutationOrigin } from "@/server/groups/request";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
type Context = { params: Promise<{ id: string }> };

export const GET = (_request: Request, { params }: Context) =>
  respond(async () => {
    const userId = await requireUser();
    const { id } = await params;
    return NextResponse.json(await getGroup(userId, id), { headers: NO_STORE });
  });

export const PATCH = (request: Request, { params }: Context) =>
  respond(async () => {
    checkMutationOrigin(request);
    const userId = await requireUser();
    const { id } = await params;
    const input = updateGroupInputSchema.parse(await request.json());
    return NextResponse.json(await updateGroup(userId, id, input), { headers: NO_STORE });
  });

export const DELETE = (_request: Request, { params }: Context) =>
  respond(async () => {
    checkMutationOrigin(_request);
    const userId = await requireUser();
    const { id } = await params;
    return NextResponse.json(await deleteGroup(userId, id), { headers: NO_STORE });
  });
