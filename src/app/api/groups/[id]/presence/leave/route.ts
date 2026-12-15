import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { disconnect } from "@/server/groups/lifecycle";
import { checkMutationOrigin } from "@/server/groups/request";

const leaveSchema = z.object({ connectionId: z.string().uuid() }).strict();
const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export const POST = async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const response = await respond(async () => {
    checkMutationOrigin(request);
    const userId = await requireUser();
    const { id } = await params;
    const input = leaveSchema.parse(JSON.parse(await request.text()));
    return NextResponse.json(await disconnect(userId, id, input.connectionId), { headers: NO_STORE });
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
};
