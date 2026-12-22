import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({
  db: { $queryRaw: vi.fn() },
}));

import { GET } from "@/app/api/health/route";
import { db } from "@/server/db";

const queryRaw = db.$queryRaw as unknown as ReturnType<typeof vi.fn>;

describe("GET /api/health", () => {
  it("returns ok when the database answers", async () => {
    queryRaw.mockResolvedValueOnce([{ "?column?": 1 }]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("returns 503 when the database fails", async () => {
    queryRaw.mockRejectedValueOnce(new Error("down"));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "error" });
  });
});
