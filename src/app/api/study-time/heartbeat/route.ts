import { requireUser, respond } from "@/server/api";
import { recordStudyHeartbeat } from "@/server/study-time";

export const POST = (req: Request) =>
  respond(async () => recordStudyHeartbeat(await requireUser(), await req.json()));
