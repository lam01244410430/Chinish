import { timingSafeEqual } from "node:crypto";
import { unauthorized } from "@/server/errors";
import { respond } from "@/server/api";
import { sweepDueGroups } from "@/server/groups/lifecycle";

function hasValidCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || !authorization) return false;

  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(authorization);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export const GET = (request: Request) =>
  respond(async () => {
    if (!hasValidCronSecret(request)) throw unauthorized();

    const deadline = Date.now() + 50_000;
    const counts = { deleted: 0, pending: 0, transferred: 0 };
    while (Date.now() < deadline) {
      const batch = await sweepDueGroups(500);
      counts.deleted += batch.deleted;
      counts.pending += batch.pending;
      counts.transferred += batch.transferred;
      if (batch.processed < 500) break;
    }
    return counts;
  });
