import { NextResponse } from "next/server";
import { requireUser, respond } from "@/server/api";
import { checkMutationOrigin } from "@/server/groups/request";
import { deleteMaterial } from "@/server/materials/library";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
type Context = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, { params }: Context) {
  const response = await respond(async () => {
    const userId = await requireUser();
    checkMutationOrigin(request);
    const { id } = await params;
    await deleteMaterial(userId, id);
    return new NextResponse(null, { status: 204, headers: NO_STORE });
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
