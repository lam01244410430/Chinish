import { NextResponse } from "next/server";
import { requireUser, respond } from "@/server/api";
import { checkMutationOrigin } from "@/server/groups/request";
import { patchMaterialAnnotations } from "@/server/materials/annotations";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
type Context = { params: Promise<{ id: string; page: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const response = await respond(async () => {
    const userId = await requireUser();
    checkMutationOrigin(request);
    const { id, page } = await params;
    const result = await patchMaterialAnnotations(userId, id, Number(page), await request.json());
    return NextResponse.json(result, { headers: NO_STORE });
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
