import { requireUser, respond } from "@/server/api";
import { createStudyGroup } from "@/server/groups";

export const POST = (req: Request) =>
  respond(async () => createStudyGroup(await requireUser(), await req.json()));
