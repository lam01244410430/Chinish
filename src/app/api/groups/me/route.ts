import { NextResponse } from "next/server";
import { requireUser, respond } from "@/server/api";
import { getMyGroup } from "@/server/groups/access";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export const GET = () =>
  respond(async () => NextResponse.json(await getMyGroup(await requireUser()), { headers: NO_STORE }));
