import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { startOfficialExam } from "@/server/exams";

const body = z.object({ paperId: z.string().max(20) });

export const POST = (req: Request) =>
  respond(async () => {
    const userId = await requireUser();
    return startOfficialExam(userId, body.parse(await req.json()).paperId);
  });
