import { NextResponse } from "next/server";
import { requireUser, respond } from "@/server/api";
import { badRequest } from "@/server/errors";
import { getMaterialAnnotations } from "@/server/materials/annotations";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const response = await respond(async () => {
    const userId = await requireUser();
    const { id } = await params;
    const rawAfter = new URL(request.url).searchParams.get("after");
    const after = rawAfter === null ? 0 : Number(rawAfter);
    if ((rawAfter !== null && !/^\d+$/.test(rawAfter)) || !Number.isSafeInteger(after) || after < 0) {
      throw badRequest("Invalid annotation cursor");
    }
    return NextResponse.json(await getMaterialAnnotations(userId, id, after), { headers: NO_STORE });
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
