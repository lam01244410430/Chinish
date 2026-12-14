import { NextResponse } from "next/server";
import { respond } from "@/server/api";
import { listLobby } from "@/server/groups/access";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export const GET = (request: Request) =>
  respond(async () => {
    const cursor = new URL(request.url).searchParams.get("cursor") ?? undefined;
    return NextResponse.json(await listLobby(cursor), { headers: NO_STORE });
  });
