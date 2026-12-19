import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { joinStudyGroupByCode } from "@/server/groups";

const body = z.strictObject({ code: z.string().min(1).max(20) });

export const POST = (req: Request) =>
  respond(async () => joinStudyGroupByCode(await requireUser(), body.parse(await req.json()).code));
