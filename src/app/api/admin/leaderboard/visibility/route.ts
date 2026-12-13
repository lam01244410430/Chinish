import { z } from "zod";
import { requirePermission } from "@/server/admin-auth";
import { setUserLeaderboardHidden } from "@/server/admin-leaderboard";
import { respond } from "@/server/api";
import { badRequest } from "@/server/errors";
import { isAllowedOrigin } from "@/server/origin";

const visibilityBody = z.strictObject({
  userId: z.string().trim().min(1).max(128),
  hidden: z.boolean(),
  reason: z.string().trim().min(1).max(300).optional(),
});

export async function POST(request: Request) {
  const response = await respond(async () => {
    const actor = await requirePermission("leaderboard");
    if (!isAllowedOrigin(request.headers.get("origin"), process.env.AUTH_URL ?? process.env.NEXTAUTH_URL, request.url)) {
      throw badRequest("Unexpected request origin");
    }
    if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") throw badRequest("Expected application/json");
    const { userId, hidden, reason } = visibilityBody.parse(await request.json());
    const { leaderboardHidden } = await setUserLeaderboardHidden({ actorId: actor.id, userId, hidden, reason });
    return { ok: true, userId, leaderboardHidden };
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
