import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { heartbeat } from "@/server/groups/lifecycle";
import { GROUP_ACTIVITIES } from "@/server/groups/presence-config";
import { checkMutationOrigin } from "@/server/groups/request";

const presenceSchema = z.object({
  connectionId: z.string().uuid(),
  activity: z.enum(GROUP_ACTIVITIES),
}).strict();
const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export const POST = async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const response = await respond(async () => {
    checkMutationOrigin(request);
    const userId = await requireUser();
    const { id } = await params;
    const input = presenceSchema.parse(await request.json());
    return NextResponse.json(await heartbeat(userId, id, input.connectionId, input.activity), { headers: NO_STORE });
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
};
