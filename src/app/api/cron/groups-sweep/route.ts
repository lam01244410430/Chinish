import { unauthorized } from "@/server/errors";
import { respond } from "@/server/api";
import { hasValidCronSecret } from "@/server/cron-auth";
import { sweepDueGroups } from "@/server/groups/lifecycle";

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
