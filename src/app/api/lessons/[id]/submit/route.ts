import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { prepareLessonSubmission, submitLesson } from "@/server/lessons";
import { lessonStream } from "@/server/lesson-stream";

const body = z.object({ attemptId: z.string(), answers: z.record(z.string(), z.union([z.string(), z.record(z.string(), z.string())])).optional() });

export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const userId = await requireUser();
    const b = body.parse(await req.json());
    if (req.headers.get("accept")?.includes("application/x-ndjson")) {
      const prepared = await prepareLessonSubmission(userId, (await ctx.params).id, b.attemptId, b.answers ?? {});
      return lessonStream(prepared.result, prepared.persist);
    }
    return submitLesson(userId, (await ctx.params).id, b.attemptId);
  });
