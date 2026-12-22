import { z } from "zod";
import { respond } from "@/server/api";
import { authIpDigest, recordSignupAttempt, signupAllowed } from "@/server/auth-rate-limit";
import { tooManyRequests } from "@/server/errors";
import { createUser } from "@/server/users";

const body = z.object({ email: z.string(), password: z.string(), name: z.string().max(80).optional() });

export const POST = (req: Request) =>
  respond(async () => {
    const ipHmac = authIpDigest(req.headers.get("x-forwarded-for"));
    if (ipHmac) {
      if (!(await signupAllowed(ipHmac))) throw tooManyRequests("Too many signups from this network. Try again later.");
      await recordSignupAttempt(ipHmac);
    }
    return createUser(body.parse(await req.json()));
  });
