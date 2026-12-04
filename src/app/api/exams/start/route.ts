import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { startExam } from "@/server/exams";

const body = z.object({ standard: z.enum(["2.0", "3.0"]), level: z.number().int().min(1).max(6) });

export const POST = (req: Request) =>
  respond(async () => {
    const userId = await requireUser();
    const b = body.parse(await req.json());
    return startExam(userId, b.standard, b.level);
  });
