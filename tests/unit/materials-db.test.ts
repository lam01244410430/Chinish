import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUserId } = vi.hoisted(() => ({ currentUserId: vi.fn() }));
vi.mock("@/server/auth", () => ({ currentUserId }));

import { DELETE } from "@/app/api/materials/[id]/route";
import { PUT } from "@/app/api/materials/[id]/progress/route";
import { GET, POST } from "@/app/api/materials/route";
import { MAX_FILE_BYTES } from "@/lib/materials";
import { db } from "@/server/db";

const prefix = `materials-db-${randomUUID()}-`;
const userIds = new Set<string>();
const previousAuthUrl = process.env.AUTH_URL;
const origin = "http://localhost:3100";

async function makeUser(): Promise<string> {
  const id = `${prefix}${randomUUID()}`;
  await db.user.create({ data: { id, email: `${id}@example.test` } });
  userIds.add(id);
  return id;
}

function payload(overrides: Record<string, unknown> = {}) {
  return {
    sha256: "a".repeat(64),
    fileName: "sample.pdf",
    sizeBytes: 1_024,
    pageCount: 3,
    ...overrides,
  };
}

function post(userId: string | null, value: unknown) {
  currentUserId.mockResolvedValue(userId);
  return POST(new Request(`${origin}/api/materials`, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(value),
  }));
}

function putProgress(userId: string | null, id: string, page: number) {
  currentUserId.mockResolvedValue(userId);
  return PUT(new Request(`${origin}/api/materials/${id}/progress`, {
    method: "PUT",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ page }),
  }), { params: Promise.resolve({ id }) });
}

function deleteMaterial(userId: string | null, id: string) {
  currentUserId.mockResolvedValue(userId);
  return DELETE(new Request(`${origin}/api/materials/${id}`, {
    method: "DELETE",
    headers: { Origin: origin },
  }), { params: Promise.resolve({ id }) });
}

async function expectNoStore(response: Response) {
  expect(response.headers.get("cache-control")).toBe("private, no-store");
}

async function expectApiError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  await expectNoStore(response);
  expect(await response.json()).toMatchObject({ error: { code } });
}

beforeAll(() => {
  const url = new URL(process.env.DATABASE_URL!);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("Materials API tests require a local test database");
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

describe("materials metadata API", () => {
  it("creates once, then returns the same row without changing title or reading position", async () => {
    const ownerId = await makeUser();
    const created = await post(ownerId, payload({ fileName: "  First.pdf" }));
    expect(created.status).toBe(201);
    await expectNoStore(created);
    const first = await created.json() as { id: string; title: string; lastPage: number };
    expect(first).toMatchObject({ title: "First", lastPage: 1 });

    const progress = await putProgress(ownerId, first.id, 2);
    expect(progress.status).toBe(204);
    await expectNoStore(progress);

    const repeated = await post(ownerId, payload({
      fileName: "Renamed.pdf",
      sizeBytes: 2_048,
      pageCount: 4,
    }));
    expect(repeated.status).toBe(200);
    await expectNoStore(repeated);
    expect(await repeated.json()).toMatchObject({
      id: first.id,
      title: "First",
      lastPage: 2,
      fileName: "Renamed.pdf",
    });
  });

  it("allows the same content hash in separate users' libraries", async () => {
    const firstOwner = await makeUser();
    const secondOwner = await makeUser();
    const first = await post(firstOwner, payload());
    const second = await post(secondOwner, payload());
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect((await first.json()).id).not.toBe((await second.json()).id);
  });

  it("truncates long PDF filenames to a 200-character title", async () => {
    const ownerId = await makeUser();
    const response = await post(ownerId, payload({ fileName: `${"L".repeat(250)}.pdf` }));
    expect(response.status).toBe(201);
    expect((await response.json()).title).toBe("L".repeat(200));
  });

  it("handles concurrent duplicate posts and stores one row", async () => {
    const ownerId = await makeUser();
    const responses = await Promise.all(Array.from({ length: 8 }, () => post(ownerId, payload())));
    expect(responses.every((response) => [200, 201].includes(response.status))).toBe(true);
    for (const response of responses) await expectNoStore(response);
    const bodies = await Promise.all(responses.map((response) => response.json() as Promise<{ id: string }>));
    expect(new Set(bodies.map(({ id }) => id)).size).toBe(1);
    expect(await db.material.count({ where: { ownerId } })).toBe(1);
  });

  it("rejects invalid hashes, filenames, sizes, and page counts", async () => {
    const ownerId = await makeUser();
    const invalid = [
      payload({ sha256: "A".repeat(64) }),
      payload({ fileName: "sample.txt" }),
      payload({ sizeBytes: MAX_FILE_BYTES + 1 }),
      payload({ pageCount: 0 }),
    ];
    for (const value of invalid) {
      await expectApiError(await post(ownerId, value), 400, "bad_request");
    }
  });

  it("enforces the 500-material cap", async () => {
    const ownerId = await makeUser();
    await db.material.createMany({
      data: Array.from({ length: 500 }, (_, index) => ({
        ownerId,
        sha256: index.toString(16).padStart(64, "0"),
        title: `Paper ${index}`,
        fileName: `paper-${index}.pdf`,
        sizeBytes: 1,
        pageCount: 1,
      })),
    });
    await expectApiError(await post(ownerId, payload({ sha256: "f".repeat(64) })), 409, "too_many");
  });

  it("lists only the caller's materials with the newest update first", async () => {
    const ownerId = await makeUser();
    const otherId = await makeUser();
    const first = await (await post(ownerId, payload({ sha256: "1".repeat(64) }))).json() as { id: string };
    const second = await (await post(ownerId, payload({ sha256: "2".repeat(64) }))).json() as { id: string };
    await post(otherId, payload({ sha256: "3".repeat(64) }));
    await db.material.update({ where: { id: first.id }, data: { updatedAt: new Date(Date.now() - 60_000) } });

    currentUserId.mockResolvedValue(ownerId);
    const response = await GET();
    expect(response.status).toBe(200);
    await expectNoStore(response);
    const body = await response.json() as { items: Array<{ id: string; updatedAt: string }> };
    expect(body.items.map(({ id }) => id)).toEqual([second.id, first.id]);
    expect(body.items[0]?.updatedAt).toBeTruthy();
  });

  it("validates progress bounds and deletes an owned row", async () => {
    const ownerId = await makeUser();
    const created = await (await post(ownerId, payload())).json() as { id: string };
    await expectApiError(await putProgress(ownerId, created.id, 0), 400, "bad_request");
    await expectApiError(await putProgress(ownerId, created.id, 4), 400, "bad_request");
    const valid = await putProgress(ownerId, created.id, 3);
    expect(valid.status).toBe(204);
    await expectNoStore(valid);
    const removed = await deleteMaterial(ownerId, created.id);
    expect(removed.status).toBe(204);
    await expectNoStore(removed);
    expect(await db.material.findUnique({ where: { id: created.id } })).toBeNull();
  });

  it("returns private 401 and owner-scoped 404 responses for every material-id route", async () => {
    const ownerId = await makeUser();
    const strangerId = await makeUser();
    const material = await (await post(ownerId, payload())).json() as { id: string };

    await expectApiError(await deleteMaterial(null, material.id), 401, "unauthorized");
    await expectApiError(await putProgress(null, material.id, 1), 401, "unauthorized");
    await expectApiError(await deleteMaterial(strangerId, material.id), 404, "not_found");
    await expectApiError(await putProgress(strangerId, material.id, 1), 404, "not_found");
  });

  it("requires authentication on the library routes and marks errors private", async () => {
    currentUserId.mockResolvedValue(null);
    const list = await GET();
    await expectApiError(list, 401, "unauthorized");
    const create = await post(null, payload());
    await expectApiError(create, 401, "unauthorized");
  });
});
