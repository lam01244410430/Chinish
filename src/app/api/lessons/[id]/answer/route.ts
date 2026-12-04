import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { answerExercise } from "@/server/lessons";

const body = z.object({
  attemptId: z.string(),
  exerciseIndex: z.number().int().min(0),
  answer: z.union([z.string(), z.record(z.string(), z.string())]),
});

export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const userId = await requireUser();
    const b = body.parse(await req.json());
    return answerExercise(userId, (await ctx.params).id, b.attemptId, b.exerciseIndex, b.answer);
  });
