import { randomUUID } from "node:crypto";
import { copy, del, get, list } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareOfficialAssetUpload, publishOfficialAsset, repairOfficialPaperAvailability, setOfficialPaperEnabled } from "@/app/(management)/admin/exams/official/actions";
import { requirePermission } from "@/server/admin-auth";
import { adminOfficialCatalog, getUploadDestination, officialActions } from "@/server/admin-official";
import { db } from "@/server/db";
import { startOfficialExam } from "@/server/exams";
import { expectedOfficialFiles, listOfficialPapers } from "@/server/official";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/admin-auth", () => ({ requirePermission: vi.fn() }));
vi.mock("@vercel/blob/client", () => ({ generateClientTokenFromReadWriteToken: vi.fn() }));
vi.mock("@vercel/blob", () => ({ copy: vi.fn(), del: vi.fn(), get: vi.fn(), list: vi.fn() }));

const id = "hsk2-6";
const file = "after-01.png";
const target = `official/${id}/${file}`;
const allFiles = expectedOfficialFiles(id).map((name) => `official/${id}/${name}`);
const input = { id, file, originalName: file, size: 15 };
const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
let actor: Awaited<ReturnType<typeof requirePermission>>;

function configureFiles(files: string[]) {
  vi.mocked(list).mockImplementation(async ({ prefix } = {}) => ({
    blobs: files.filter((name) => !prefix || name.startsWith(prefix)).map((pathname) => ({ pathname }) as never),
    hasMore: false,
  }));
}

function stagedFile(bytes: Uint8Array, fullSize = input.size) {
  return {
    statusCode: 200 as const,
    stream: new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close(); } }),
    headers: new Headers({ "content-range": `bytes 0-7/${fullSize}` }),
    blob: { contentType: "image/png", size: 8 } as never,
  };
}

beforeAll(async () => {
  actor = await db.user.create({ data: { email: `${randomUUID()}@example.test`, role: "ADMIN" }, select: { id: true, email: true, name: true, role: true } });
});

beforeEach(async () => {
  await db.officialPaperOverride.deleteMany({ where: { paperId: id } });
  await db.adminAuditLog.deleteMany({ where: { actorId: actor.id } });
  vi.clearAllMocks();
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-token");
  vi.stubEnv("OFFICIAL_PAPERS_DIR", undefined);
  vi.mocked(requirePermission).mockResolvedValue(actor);
  vi.mocked(get).mockResolvedValue(null);
  vi.mocked(generateClientTokenFromReadWriteToken).mockResolvedValue("scoped-upload-pass");
  vi.mocked(copy).mockResolvedValue({ pathname: target } as never);
  vi.mocked(del).mockResolvedValue(undefined);
  configureFiles(allFiles.filter((name) => name !== target));
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await db.officialPaperOverride.deleteMany({ where: { paperId: id } });
  await db.adminAuditLog.deleteMany({ where: { actorId: actor.id } });
  await db.user.delete({ where: { id: actor.id } });
});

describe("official paper administration", () => {
  it("checks every expected asset without exposing keys or mistaking a listing failure for absence", async () => {
    expect(getUploadDestination(id, "page-99.png")).toBeNull();
    expect(getUploadDestination(id, "../audio.mp3")).toBeNull();
    const { rows } = await adminOfficialCatalog();
    const paper = rows.find((row) => row.id === id)!;
    expect(paper.assets.map((asset) => asset.name)).toEqual(expectedOfficialFiles(id));
    expect(paper.assets.filter(({ present }) => !present)).toEqual([{ name: file, afterExam: true, present: false, type: "image/png" }]);
    expect(paper.sections[0]).not.toHaveProperty("items");
    vi.mocked(list).mockRejectedValueOnce(new Error("permission denied"));
    const unavailable = await adminOfficialCatalog();
    expect(unavailable.canUpload).toBe(false);
    expect(unavailable.rows.find((row) => row.id === id)!.assets.every(({ present }) => present === null)).toBe(true);
  });

  it("requires exams permission even for invalid mutation input", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new Error("Permission denied"));
    await expect(setOfficialPaperEnabled(id, false)).rejects.toThrow("Permission denied");
    await expect(prepareOfficialAssetUpload(null)).rejects.toThrow("Permission denied");
    await expect(publishOfficialAsset(null)).rejects.toThrow("Permission denied");
    await expect(repairOfficialPaperAvailability(id)).rejects.toThrow("Permission denied");
    expect(vi.mocked(requirePermission).mock.calls).toEqual([["exams"], ["exams"], ["exams"], ["exams"]]);
    expect(list).not.toHaveBeenCalled();
  });

  it("publishes only an authorized missing asset and makes a complete paper available without the legacy marker", async () => {
    await expect(prepareOfficialAssetUpload({ ...input, originalName: "page-01.png" })).resolves.toEqual({ error: "invalidAsset" });
    expect(generateClientTokenFromReadWriteToken).not.toHaveBeenCalled();
    const prepared = await prepareOfficialAssetUpload(input);
    if ("error" in prepared) throw new Error(prepared.error);
    expect(prepared.clientToken).toBe("scoped-upload-pass");
    expect(generateClientTokenFromReadWriteToken).toHaveBeenCalledWith(expect.objectContaining({
      pathname: prepared.pathname, allowedContentTypes: ["image/png"], maximumSizeInBytes: input.size, allowOverwrite: false, ttlDays: 1,
    }));
    const granted = { ...input, grantId: prepared.grantId };
    await expect(publishOfficialAsset({ ...granted, file: "page-01.png" })).resolves.toEqual({ error: "invalidAsset" });
    await expect(publishOfficialAsset({ ...granted, originalName: "page-01.png" })).resolves.toEqual({ error: "invalidAsset" });
    expect(get).not.toHaveBeenCalled();
    vi.mocked(get).mockResolvedValueOnce(stagedFile(new Uint8Array(8)));
    await expect(publishOfficialAsset(granted)).resolves.toEqual({ error: "invalidAsset" });
    expect(copy).not.toHaveBeenCalled();
    vi.mocked(get).mockResolvedValueOnce(stagedFile(png));
    vi.mocked(copy).mockRejectedValueOnce(new Error("copy failed"));
    await expect(publishOfficialAsset(granted)).resolves.toEqual({ error: "uploadFailed" });
    expect(await db.officialPaperOverride.findUnique({ where: { paperId: id } })).toBeNull();
    expect(await db.adminAuditLog.count({ where: { actorId: actor.id, action: officialActions.upload } })).toBe(0);
    vi.mocked(get).mockResolvedValueOnce(stagedFile(png));
    await expect(publishOfficialAsset(granted)).resolves.toEqual({ success: true });
    expect(copy).toHaveBeenLastCalledWith(prepared.pathname, target, expect.objectContaining({ access: "private", allowOverwrite: false }));
    expect(await db.adminAuditLog.count({ where: { actorId: actor.id, action: officialActions.upload, targetId: id } })).toBe(1);
    configureFiles(allFiles);
    await expect(prepareOfficialAssetUpload(input)).resolves.toEqual({ error: "alreadyPresent" });
    expect((await listOfficialPapers()).find((paper) => paper.id === id)?.available).toBe(true);

    await setOfficialPaperEnabled(id, false);
    expect((await listOfficialPapers()).find((paper) => paper.id === id)).toBeUndefined();
    await expect(startOfficialExam(actor.id, id)).rejects.toThrow("Unknown exam");
    await setOfficialPaperEnabled(id, true);
    await expect(startOfficialExam(actor.id, id)).resolves.toHaveProperty("attemptId");
  });

  it.each(["prepare retry", "publish retry", "catalog repair"] as const)("recovers a copied asset's audit via %s after database rollback", async (recovery) => {
    await repairOfficialPaperAvailability(id);
    expect(await db.officialPaperOverride.findUnique({ where: { paperId: id } })).toBeNull();

    const prepared = await prepareOfficialAssetUpload(input);
    if ("error" in prepared) throw new Error(prepared.error);
    vi.mocked(get).mockResolvedValueOnce(stagedFile(png));
    vi.mocked(copy).mockImplementationOnce(async () => {
      configureFiles(allFiles);
      return { pathname: target } as never;
    });
    const transaction = db.$transaction.bind(db);
    const rollback = vi.spyOn(db, "$transaction").mockImplementation((work, options) => transaction(async (tx) => {
      if (typeof work !== "function") throw new Error("Expected an interactive transaction");
      const result = await work(tx);
      if (vi.mocked(copy).mock.calls.length) throw new Error("Simulated commit failure after Blob copy");
      return result;
    }, options));
    try {
      await expect(publishOfficialAsset({ ...input, grantId: prepared.grantId })).resolves.toEqual({ error: "uploadFailed" });
    } finally {
      rollback.mockRestore();
    }
    const { rows } = await adminOfficialCatalog();
    const stranded = rows.find((row) => row.id === id)!;
    expect(stranded.assets.every(({ present }) => present)).toBe(true);
    expect(stranded.available).toBe(false);
    expect(stranded.needsAuditRepair).toBe(true);
    const publication = { action: officialActions.upload, targetId: id, actorId: actor.id };
    expect(await db.adminAuditLog.count({ where: publication })).toBe(0);
    await expect(startOfficialExam(actor.id, id)).rejects.toThrow("Unknown exam");

    if (recovery === "prepare retry") {
      await expect(prepareOfficialAssetUpload(input)).resolves.toEqual({ error: "alreadyPresent" });
    } else if (recovery === "publish retry") {
      await expect(publishOfficialAsset({ ...input, grantId: prepared.grantId })).resolves.toEqual({ error: "alreadyPresent" });
    } else {
      await repairOfficialPaperAvailability(id);
    }
    const recovered = await db.adminAuditLog.findMany({ where: publication });
    expect(recovered).toHaveLength(1);
    expect(recovered[0]?.metadata).toEqual({ file, size: input.size, grantId: prepared.grantId, recovered: true });

    await expect(publishOfficialAsset({ ...input, grantId: prepared.grantId })).resolves.toEqual({ error: "alreadyPresent" });
    await expect(prepareOfficialAssetUpload(input)).resolves.toEqual({ error: "alreadyPresent" });
    await repairOfficialPaperAvailability(id);
    await repairOfficialPaperAvailability(id);
    expect(await db.adminAuditLog.count({ where: publication })).toBe(1);
    expect((await adminOfficialCatalog()).rows.find((row) => row.id === id)?.needsAuditRepair).toBe(false);
    await expect(startOfficialExam(actor.id, id)).resolves.toHaveProperty("attemptId");
    expect(copy).toHaveBeenCalledTimes(1);
    expect(await db.adminAuditLog.count({ where: { actorId: actor.id, action: officialActions.repair, targetId: id } })).toBe(1);
  });
});
