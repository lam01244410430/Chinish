import { NextResponse } from "next/server";
import { requireUser, respond } from "@/server/api";
import { checkMutationOrigin } from "@/server/groups/request";
import { createMaterial, listMaterials } from "@/server/materials/library";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export async function GET() {
  const response = await respond(async () => {
    const userId = await requireUser();
    return NextResponse.json({ items: await listMaterials(userId) }, { headers: NO_STORE });
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function POST(request: Request) {
  const response = await respond(async () => {
    const userId = await requireUser();
    checkMutationOrigin(request);
    const result = await createMaterial(userId, await request.json());
    return NextResponse.json(result.material, { status: result.status, headers: NO_STORE });
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
