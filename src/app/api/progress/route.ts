import { requireUser, respond } from "@/server/api";
import { getProgress } from "@/server/progress";

export const GET = () => respond(async () => getProgress(await requireUser()));
