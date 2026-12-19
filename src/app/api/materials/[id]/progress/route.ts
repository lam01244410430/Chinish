import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { checkMutationOrigin } from "@/server/groups/request";
import { updateMaterialProgress } from "@/server/materials/library";

const progressSchema = z.object({ page: z.number().int() }).strict();
const NO_STORE = { "Cache-Control": "private, no-store" } as const;
type Context = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: Context) {
  const response = await respond(async () => {
    const userId = await requireUser();
    checkMutationOrigin(request);
    const { id } = await params;
    const { page } = progressSchema.parse(await request.json());
    await updateMaterialProgress(userId, id, page);
    return new NextResponse(null, { status: 204, headers: NO_STORE });
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
