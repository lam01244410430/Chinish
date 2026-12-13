import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { auditFilters, listAdminAudit, logAdminAction } from "@/server/admin-audit";
import { db } from "@/server/db";

it("searches audit actor emails and names for literal wildcard characters", async () => {
  const prefix = `admin-audit-${randomUUID()}`;
  const literalId = `${prefix}-literal`;
  const otherId = `${prefix}-other`;
  const email = `${prefix}_staff@example.com`;
  const name = `${prefix}% Staff`;
  try {
    await db.user.createMany({ data: [
      { id: literalId, email, name },
      { id: otherId, email: `${prefix}xstaff@example.com`, name: `${prefix}x Staff` },
    ] });
    for (const actorId of [literalId, otherId]) {
      await logAdminAction({ actorId, action: "test.search", targetType: "test", targetId: actorId });
    }
    for (const actor of [`${prefix.toUpperCase()}_STAFF`, name]) {
      const result = await listAdminAudit(auditFilters.parse({ actor }));
      expect(result.rows.map((row) => row.targetId)).toEqual([literalId]);
    }
  } finally {
    await db.adminAuditLog.deleteMany({ where: { actorId: { in: [literalId, otherId] } } });
    await db.user.deleteMany({ where: { id: { in: [literalId, otherId] } } });
  }
});
