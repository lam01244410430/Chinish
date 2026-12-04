import { z } from "zod";
import { requireUser, respond } from "@/server/api";
import { removeWord, saveWord } from "@/server/review";

const body = z.object({ wordId: z.string() });

export const POST = (req: Request) =>
  respond(async () => saveWord(await requireUser(), body.parse(await req.json()).wordId));

export const DELETE = (req: Request) =>
  respond(async () => removeWord(await requireUser(), body.parse(await req.json()).wordId));
