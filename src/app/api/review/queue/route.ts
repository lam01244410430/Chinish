import { requireUser, respond } from "@/server/api";
import { getQueue } from "@/server/review";

export const GET = () => respond(async () => getQueue(await requireUser()));
