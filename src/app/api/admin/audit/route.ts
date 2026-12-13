import { NextResponse } from "next/server";
import { requirePermission } from "@/server/admin-auth";
import { auditFilters, listAdminAudit } from "@/server/admin-audit";
import { respond } from "@/server/api";

export function GET(request: Request) {
  return respond(async () => {
    await requirePermission("audit");
    const filters = auditFilters.parse(Object.fromEntries(new URL(request.url).searchParams));
    return NextResponse.json(await listAdminAudit(filters), { headers: { "Cache-Control": "private, no-store" } });
  });
}
