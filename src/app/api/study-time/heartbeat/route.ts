import { requireUser, respond } from "@/server/api";
import { checkMutationOrigin } from "@/server/groups/request";
import { recordStudyHeartbeat } from "@/server/study-time";

export const POST = (request: Request) =>
  respond(async () => {
    checkMutationOrigin(request);
    return recordStudyHeartbeat(await requireUser(), await request.json());
  });
