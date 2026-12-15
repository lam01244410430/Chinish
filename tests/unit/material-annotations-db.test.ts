import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUserId } = vi.hoisted(() => ({ currentUserId: vi.fn() }));
vi.mock("@/server/auth", () => ({ currentUserId }));

import { DELETE } from "@/app/api/materials/[id]/route";
import { GET as getAnnotations } from "@/app/api/materials/[id]/annotations/route";
import { PATCH } from "@/app/api/materials/[id]/annotations/[page]/route";
import { POST } from "@/app/api/materials/route";
import {
  MAX_ANNOTATION_RESPONSE_BYTES,
  MAX_PAGE_ANNOTATION_BYTES,
  type Stroke,
} from "@/lib/material-annotations";
import { db } from "@/server/db";

const prefix = `material-annotations-${randomUUID()}-`;
const userIds = new Set<string>();
const origin = "http://localhost:3100";
const previousAuthUrl = process.env.AUTH_URL;

async function makeUser(): Promise<string> {
  const id = `${prefix}${randomUUID()}`;
  await db.user.create({ data: { id, email: `${id}@example.test` } });
  userIds.add(id);
  return id;
}

function materialInput() {
  return {
    sha256: randomUUID().replaceAll("-", "").padEnd(64, "a").slice(0, 64),
    fileName: "sample.pdf",
    sizeBytes: 1_024,
    pageCount: 3,
  };
}

function stroke(id: string, overrides: Partial<Stroke> = {}): Stroke {
  return {
    id,
    tool: "pen",
    color: "#111827",
    width: 0.003,
    points: [0.1, 0.2, 0.3, 0.4],
    ...overrides,
  };
}

async function createMaterial(ownerId: string): Promise<string> {
  currentUserId.mockResolvedValue(ownerId);
  const response = await POST(new Request(`${origin}/api/materials`, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(materialInput()),
  }));
  expect(response.status).toBe(201);
  return (await response.json() as { id: string }).id;
}

function get(ownerId: string | null, id: string, after?: number | string) {
  currentUserId.mockResolvedValue(ownerId);
  const query = after === undefined ? "" : `?after=${encodeURIComponent(String(after))}`;
  return getAnnotations(new Request(`${origin}/api/materials/${id}/annotations${query}`), {
    params: Promise.resolve({ id }),
  });
}

function patch(ownerId: string | null, id: string, page: string, value: unknown) {
  currentUserId.mockResolvedValue(ownerId);
  return PATCH(new Request(`${origin}/api/materials/${id}/annotations/${page}`, {
    method: "PATCH",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(value),
  }), { params: Promise.resolve({ id, page }) });
}

function deleteMaterial(ownerId: string, id: string) {
  currentUserId.mockResolvedValue(ownerId);
  return DELETE(new Request(`${origin}/api/materials/${id}`, {
    method: "DELETE",
    headers: { Origin: origin },
  }), { params: Promise.resolve({ id }) });
}

async function expectNoStore(response: Response) {
  expect(response.headers.get("cache-control")).toBe("private, no-store");
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  await expectNoStore(response);
  expect(await response.json()).toMatchObject({ error: { code } });
}

async function addOne(ownerId: string, id: string, value: Stroke) {
  const response = await patch(ownerId, id, "1", { add: [value], remove: [] });
  expect(response.status).toBe(200);
  await expectNoStore(response);
  return response.json() as Promise<{ version: number }>;
}

beforeAll(() => {
  const url = new URL(process.env.DATABASE_URL!);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("Material annotation tests require a local test database");
  }
  process.env.AUTH_URL = origin;
});

beforeEach(() => currentUserId.mockReset());

afterAll(async () => {
  if (userIds.size) await db.user.deleteMany({ where: { id: { in: [...userIds] } } });
  await db.$disconnect();
  if (previousAuthUrl === undefined) delete process.env.AUTH_URL;
  else process.env.AUTH_URL = previousAuthUrl;
});

describe("material annotations API", () => {
  it("creates at version 1 and replaces a matching id at the next version", async () => {
    const ownerId = await makeUser();
    const materialId = await createMaterial(ownerId);

    expect(await addOne(ownerId, materialId, stroke("stroke-id-0001"))).toEqual({ version: 1 });
    expect(await addOne(ownerId, materialId, stroke("stroke-id-0001", {
      color: "#dc2626",
      points: [0.2, 0.3, 0.4, 0.5],
    }))).toEqual({ version: 2 });
    const row = await db.materialAnnotation.findUnique({
      where: { materialId_page: { materialId, page: 1 } },
    });
    expect(row?.version).toBe(2);
    expect(row?.strokes).toEqual([stroke("stroke-id-0001", {
      color: "#dc2626",
      points: [0.2, 0.3, 0.4, 0.5],
    })]);
  });

  it("removes strokes, treats unknown ids as no-ops, and deletes empty page rows", async () => {
    const ownerId = await makeUser();
    const materialId = await createMaterial(ownerId);
    await addOne(ownerId, materialId, stroke("stroke-id-0001"));
    await addOne(ownerId, materialId, stroke("stroke-id-0002"));

    const unknown = await patch(ownerId, materialId, "1", {
      add: [],
      remove: ["unknown-id-0001"],
    });
    expect(unknown.status).toBe(200);
    expect(await unknown.json()).toEqual({ version: 3 });
    let row = await db.materialAnnotation.findUnique({
      where: { materialId_page: { materialId, page: 1 } },
    });
    expect(row?.strokes).toHaveLength(2);

    const firstRemove = await patch(ownerId, materialId, "1", {
      add: [],
      remove: ["stroke-id-0001"],
    });
    expect(await firstRemove.json()).toEqual({ version: 4 });
    row = await db.materialAnnotation.findUnique({
      where: { materialId_page: { materialId, page: 1 } },
    });
    expect(row?.strokes).toEqual([stroke("stroke-id-0002")]);

    const lastRemove = await patch(ownerId, materialId, "1", {
      add: [],
      remove: ["stroke-id-0002"],
    });
    expect(await lastRemove.json()).toEqual({ version: 0 });
    expect(await db.materialAnnotation.findUnique({
      where: { materialId_page: { materialId, page: 1 } },
    })).toBeNull();
  });

  it("preserves all distinct strokes across ten concurrent page updates", async () => {
    const ownerId = await makeUser();
    const materialId = await createMaterial(ownerId);
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        patch(ownerId, materialId, "2", {
          add: [stroke(`stroke-id-${String(index).padStart(4, "0")}`)],
          remove: [],
        }),
      ),
    );
    expect(responses.every((response) => response.status === 200)).toBe(true);
    const row = await db.materialAnnotation.findUnique({
      where: { materialId_page: { materialId, page: 2 } },
    });
    expect((row?.strokes as Stroke[]).map(({ id }) => id).sort()).toEqual(
      Array.from({ length: 10 }, (_, index) => `stroke-id-${String(index).padStart(4, "0")}`).sort(),
    );
    expect(row?.version).toBe(10);
  });

  it("rejects invalid strokes, pages, and operation counts", async () => {
    const ownerId = await makeUser();
    const materialId = await createMaterial(ownerId);
    const invalid = [
      { add: [stroke("stroke-id-0001", { color: "#facc15" })], remove: [] },
      { add: [stroke("stroke-id-0001", { points: [0.1, 0.2, 1.01, 0.4] })], remove: [] },
      { add: [stroke("stroke-id-0001", { points: [0.1, 0.2, 0.3] })], remove: [] },
      { add: [stroke("stroke-id-0001", { points: Array(4002).fill(0.1) })], remove: [] },
      { add: [stroke("bad-id")], remove: [] },
      { add: [], remove: [] },
      { add: Array.from({ length: 201 }, (_, index) => stroke(`stroke-id-${String(index).padStart(4, "0")}`)), remove: [] },
    ];
    for (const value of invalid) await expectError(await patch(ownerId, materialId, "1", value), 400, "bad_request");
    await expectError(await patch(ownerId, materialId, "4", {
      add: [stroke("stroke-id-0001")],
      remove: [],
    }), 400, "bad_request");
  });

  it("rejects an oversized page with 413", async () => {
    const ownerId = await makeUser();
    const materialId = await createMaterial(ownerId);
    const largeStrokes = Array.from({ length: 200 }, (_, index) => stroke(
      `stroke-id-${String(index).padStart(4, "0")}`,
      { points: Array(4000).fill(0.1) },
    ));
    await expectError(await patch(ownerId, materialId, "1", {
      add: largeStrokes,
      remove: [],
    }), 413, "too_large");
  });

  it("rejects a page over the stroke-count limit with 409", async () => {
    const ownerId = await makeUser();
    const materialId = await createMaterial(ownerId);
    for (let batch = 0; batch < 10; batch += 1) {
      const add = Array.from({ length: 200 }, (_, index) =>
        stroke(`stroke-id-${String(batch * 200 + index).padStart(4, "0")}`),
      );
      const response = await patch(ownerId, materialId, "1", { add, remove: [] });
      expect(response.status).toBe(200);
    }
    await expectError(await patch(ownerId, materialId, "1", {
      add: [stroke("stroke-id-2000")],
      remove: [],
    }), 409, "too_many_strokes");
  });

  it("returns private 401 and owner-scoped 404 responses for GET and PATCH", async () => {
    const ownerId = await makeUser();
    const strangerId = await makeUser();
    const materialId = await createMaterial(ownerId);

    await expectError(await get(null, materialId), 401, "unauthorized");
    await expectError(await patch(null, materialId, "1", {
      add: [stroke("stroke-id-0001")],
      remove: [],
    }), 401, "unauthorized");
    await expectError(await get(strangerId, materialId), 404, "not_found");
    await expectError(await get(ownerId, materialId, ""), 400, "bad_request");
    await expectError(await get(ownerId, materialId, "1.5"), 400, "bad_request");
    await expectError(await get(ownerId, materialId, "-1"), 400, "bad_request");
    await expectError(await patch(strangerId, materialId, "1", {
      add: [stroke("stroke-id-0001")],
      remove: [],
    }), 404, "not_found");
  });

  it("returns sorted annotations and cascades them when the material is deleted", async () => {
    const ownerId = await makeUser();
    const materialId = await createMaterial(ownerId);
    await addOne(ownerId, materialId, stroke("stroke-id-0001"));
    const pageThree = await patch(ownerId, materialId, "3", {
      add: [stroke("stroke-id-0003")],
      remove: [],
    });
    expect(pageThree.status).toBe(200);

    const response = await get(ownerId, materialId);
    expect(response.status).toBe(200);
    await expectNoStore(response);
    expect(await response.json()).toMatchObject({
      pages: [{ page: 1, version: 1 }, { page: 3, version: 1 }],
      nextPage: null,
    });

    const deleted = await deleteMaterial(ownerId, materialId);
    expect(deleted.status).toBe(204);
    await expectNoStore(deleted);
    expect(await db.materialAnnotation.count({ where: { materialId } })).toBe(0);
  });

  it("paginates large annotation results within the response budget", async () => {
    const ownerId = await makeUser();
    const materialId = await createMaterial(ownerId);
    const pageStrokes = (page: number): Stroke[] => Array.from({ length: 16 }, (_, index) => ({
      id: `p${page}-s${String(index).padStart(24, "0")}`,
      tool: "pen",
      color: "#111827",
      width: 0.003,
      points: Array(4000).fill(0.1234),
    }));
    const data = Array.from({ length: 8 }, (_, index) => ({
      materialId,
      page: index + 1,
      version: 1,
      strokes: pageStrokes(index + 1),
    }));
    expect(JSON.stringify(data[0]!.strokes).length).toBeLessThanOrEqual(MAX_PAGE_ANNOTATION_BYTES);
    await db.materialAnnotation.createMany({ data });

    const pageNumbers: number[] = [];
    let after: number | null = 0;
    while (after !== null) {
      const response = await get(ownerId, materialId, after);
      expect(response.status).toBe(200);
      await expectNoStore(response);
      const body = await response.json() as {
        pages: Array<{ page: number; version: number; strokes: Stroke[] }>;
        nextPage: number | null;
      };
      expect(JSON.stringify(body).length).toBeLessThanOrEqual(MAX_ANNOTATION_RESPONSE_BYTES);
      pageNumbers.push(...body.pages.map(({ page }) => page));
      if (body.nextPage !== null) {
        expect(body.pages.at(-1)?.page).toBe(body.nextPage);
      }
      after = body.nextPage;
    }
    expect(pageNumbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
