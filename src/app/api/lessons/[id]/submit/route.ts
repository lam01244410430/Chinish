import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { submitLesson } from "@/server/lessons";

const body = z.object({ attemptId: z.string() });

export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const userId = await requireUser();
    return submitLesson(userId, (await ctx.params).id, body.parse(await req.json()).attemptId);
  });
