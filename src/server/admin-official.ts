import { stat } from "node:fs/promises";
import { list } from "@vercel/blob";
import { z } from "zod";
import { db } from "./db";
import { blobStorageEnabled, expectedOfficialFiles, officialPaperAvailability, officialFile } from "./official";

export const officialTargetType = "official_paper";
export const officialActions = {
  enable: "exams.official.enable",
  disable: "exams.official.disable",
  prepare: "exams.official.upload.prepare",
  intent: "exams.official.upload.intent",
  upload: "exams.official.upload",
  repair: "exams.official.repair",
} as const;

export const maxOfficialAssetBytes = 100 * 1024 * 1024;
export const officialUploadLifetime = 15 * 60 * 1000;
export const officialUploadIntent = z.object({
  file: z.string().max(20),
  size: z.number().int().positive().max(maxOfficialAssetBytes),
  grantId: z.string().max(64),
});

export async function listOfficialBlobFiles(prefix: string, token?: string) {
  const files = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, limit: 1000, cursor, token });
    for (const blob of page.blobs) files.add(blob.pathname);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return files;
}

export function getUploadDestination(id: string, file: string) {
  return expectedOfficialFiles(id).includes(file) ? officialFile(id, file) : null;
}

export function hasAllOfficialAssets(id: string, files: ReadonlySet<string>) {
  const expected = expectedOfficialFiles(id);
  return expected.length > 0 && expected.every((name) => files.has(`official/${id}/${name}`));
}

export function isExpectedSignature(type: string, bytes: Uint8Array) {
  if (type === "image/png") return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte);
  const [first, second, third] = bytes;
  return type === "audio/mpeg" && third !== undefined && second !== undefined && (
    (first === 73 && second === 68 && third === 51) ||
    (first === 255 && (second & 224) === 224 && (second & 6) !== 0)
  );
}

export async function adminOfficialCatalog() {
  const blob = blobStorageEnabled();
  const [papers, blobFiles] = await Promise.all([
    officialPaperAvailability(),
    blob ? listOfficialBlobFiles("official/").catch(() => null) : null,
  ]);
  const pending = new Set<string>();
  if (blobFiles) {
    const events = await db.adminAuditLog.findMany({
      where: { targetType: officialTargetType, action: { in: [officialActions.intent, officialActions.upload] } },
      select: { action: true, targetId: true, metadata: true },
    });
    const published = new Set<string>();
    for (const event of events) {
      const parsed = officialUploadIntent.pick({ file: true }).safeParse(event.metadata);
      if (!parsed.success) continue;
      const path = `official/${event.targetId}/${parsed.data.file}`;
      if (event.action === officialActions.upload) published.add(path);
      else if (blobFiles.has(path)) pending.add(path);
    }
    for (const path of published) pending.delete(path);
  }
  const rows = await Promise.all(papers.map(async (paper) => ({
    ...paper,
    needsAuditRepair: expectedOfficialFiles(paper.id).some((name) => pending.has(`official/${paper.id}/${name}`)),
    assets: await Promise.all(expectedOfficialFiles(paper.id).map(async (name) => {
      const file = officialFile(paper.id, name)!;
      const present = blob
        ? blobFiles?.has(file.blobPath) ?? null
        : await stat(file.path).then((entry) => entry.isFile(), (error: NodeJS.ErrnoException) =>
          error.code === "ENOENT" || error.code === "ENOTDIR" ? false : null);
      return { name, type: file.type, afterExam: file.afterExam, present };
    })),
  })));
  return { rows, blob, canUpload: blob && Boolean(process.env.BLOB_READ_WRITE_TOKEN) && blobFiles !== null };
}
