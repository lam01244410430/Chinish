import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { saveAnswers } from "@/server/exams";

const body = z.object({ answers: z.record(z.string().regex(/^\d+$/), z.string().max(2000)) });

export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const userId = await requireUser();
    const b = body.parse(await req.json());
    return saveAnswers(userId, (await ctx.params).id, b.answers);
  });
