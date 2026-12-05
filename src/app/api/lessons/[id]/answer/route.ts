import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { answerExercise, prepareLessonAnswer } from "@/server/lessons";
import { lessonStream } from "@/server/lesson-stream";

const body = z.object({
  attemptId: z.string(),
  exerciseIndex: z.number().int().min(0),
  answer: z.union([z.string(), z.record(z.string(), z.string())]),
});

export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const userId = await requireUser();
    const b = body.parse(await req.json());
    if (req.headers.get("accept")?.includes("application/x-ndjson")) {
      const prepared = await prepareLessonAnswer(userId, (await ctx.params).id, b.attemptId, b.exerciseIndex, b.answer);
      return lessonStream(prepared.feedback, prepared.persist);
    }
    return answerExercise(userId, (await ctx.params).id, b.attemptId, b.exerciseIndex, b.answer);
  });
