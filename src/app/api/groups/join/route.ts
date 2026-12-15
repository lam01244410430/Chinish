import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { digestClientIp } from "@/server/groups/invites";
import { joinByCode } from "@/server/groups/membership";
import { checkMutationOrigin } from "@/server/groups/request";

const body = z.object({ code: z.string() }).strict();
const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export const POST = (request: Request) =>
  respond(async () => {
    checkMutationOrigin(request);
    const userId = await requireUser();
    const input = body.parse(await request.json());
    const member = await joinByCode(userId, input.code, digestClientIp(request.headers.get("x-forwarded-for")));
    return NextResponse.json(member, { headers: NO_STORE });
  });
