import { z } from "zod";
import { respond } from "@/server/api";
import { createUser } from "@/server/users";

const body = z.object({ email: z.string(), password: z.string(), name: z.string().max(80).optional() });

export const POST = (req: Request) => respond(async () => createUser(body.parse(await req.json())));
