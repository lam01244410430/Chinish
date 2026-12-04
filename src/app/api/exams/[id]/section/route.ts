import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { nextSection } from "@/server/exams";

const body = z.object({ from: z.number().int().min(0) });

export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    const userId = await requireUser();
    const b = body.parse(await req.json());
    return nextSection(userId, (await ctx.params).id, b.from);
  });
