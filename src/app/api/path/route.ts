import { requireUser, respond } from "@/server/api";
import { getPath } from "@/server/path";

export const GET = () => respond(async () => getPath(await requireUser()));
