import { NextResponse } from "next/server";
import { requireUser, respond } from "@/server/api";
import { getMaterialAnnotations } from "@/server/materials/annotations";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const response = await respond(async () => {
    const userId = await requireUser();
    const { id } = await params;
    return NextResponse.json({ pages: await getMaterialAnnotations(userId, id) }, { headers: NO_STORE });
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
