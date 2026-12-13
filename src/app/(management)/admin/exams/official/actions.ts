"use server";

import type { Prisma } from "@prisma/client";
import { copy, del, get } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAdminAction } from "@/server/admin-audit";
import { requirePermission } from "@/server/admin-auth";
import {
  getUploadDestination, hasAllOfficialAssets, isExpectedSignature, listOfficialBlobFiles, maxOfficialAssetBytes,
  officialActions, officialTargetType, officialUploadIntent, officialUploadLifetime,
} from "@/server/admin-official";
import { db } from "@/server/db";
import { blobStorageEnabled, expectedOfficialFiles } from "@/server/official";

const asset = z.object({ id: z.string().max(20), file: z.string().max(20) });
const uploadDetails = asset.extend({ size: z.number().int().positive().max(maxOfficialAssetBytes) });
const selectedUpload = uploadDetails.extend({ originalName: asset.shape.file });
const uploadGrant = selectedUpload.extend({ grantId: z.string().max(64) });

function refreshCatalog() {
  revalidatePath("/admin/exams/official");
  revalidatePath("/exam");
}

async function lockOfficialAssets(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext('official_paper_assets'), hashtext(${id}))`;
}

function markBlobReady(tx: Prisma.TransactionClient, id: string) {
  return tx.officialPaperOverride.upsert({
    where: { paperId: id }, create: { paperId: id, blobReady: true }, update: { blobReady: true },
  });
}

function assetAudit(id: string, file: string) {
  return { targetId: id, targetType: officialTargetType, metadata: { path: ["file"], equals: file } };
}

function latestUploadIntent(tx: Prisma.TransactionClient, id: string, file: string) {
  return tx.adminAuditLog.findFirst({
    where: { ...assetAudit(id, file), action: officialActions.intent },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, actorId: true, metadata: true },
  });
}

async function reconcilePublishedAsset(tx: Prisma.TransactionClient, id: string, file: string, actorId: string) {
  if (await tx.adminAuditLog.findFirst({
    where: { ...assetAudit(id, file), action: officialActions.upload }, select: { id: true },
  })) return;
  const intent = await latestUploadIntent(tx, id, file);
  const metadata = officialUploadIntent.safeParse(intent?.metadata);
  if (!metadata.success) return;
  await logAdminAction({
    actorId: intent?.actorId ?? actorId, action: officialActions.upload, targetType: officialTargetType, targetId: id,
    metadata: { ...metadata.data, recovered: true },
  }, tx);
}

export async function setOfficialPaperEnabled(id: string, enabled: boolean) {
  const actor = await requirePermission("exams");
  if (typeof id !== "string" || typeof enabled !== "boolean" || !expectedOfficialFiles(id).length) return;
  await db.$transaction(async (tx) => {
    await tx.officialPaperOverride.upsert({ where: { paperId: id }, create: { paperId: id, enabled }, update: { enabled } });
    await logAdminAction({
      actorId: actor.id, action: enabled ? officialActions.enable : officialActions.disable, targetType: officialTargetType, targetId: id,
    }, tx);
  });
  refreshCatalog();
}

export async function repairOfficialPaperAvailability(id: string) {
  const actor = await requirePermission("exams");
  if (typeof id !== "string" || !expectedOfficialFiles(id).length || !blobStorageEnabled()) return;
  await db.$transaction(async (tx) => {
    await lockOfficialAssets(tx, id);
    const override = await tx.officialPaperOverride.findUnique({ where: { paperId: id } });
    const files = await listOfficialBlobFiles(`official/${id}/`);
    const intents = await tx.adminAuditLog.findMany({
      where: { action: officialActions.intent, targetType: officialTargetType, targetId: id },
      select: { metadata: true },
    });
    const candidates = new Set(intents.flatMap(({ metadata }) => {
      const parsed = officialUploadIntent.safeParse(metadata);
      return parsed.success ? [parsed.data.file] : [];
    }));
    for (const file of candidates) {
      const destination = getUploadDestination(id, file);
      if (destination && files.has(destination.blobPath)) await reconcilePublishedAsset(tx, id, file, actor.id);
    }
    if (override?.blobReady || override?.enabled === false) return;
    if (!hasAllOfficialAssets(id, files)) return;
    await markBlobReady(tx, id);
    await logAdminAction({
      actorId: actor.id, action: officialActions.repair, targetType: officialTargetType, targetId: id,
    }, tx);
  }, { timeout: 30_000 });
  refreshCatalog();
}

export async function prepareOfficialAssetUpload(input: unknown) {
  const actor = await requirePermission("exams");
  const parsed = selectedUpload.safeParse(input);
  if (!parsed.success || parsed.data.originalName !== parsed.data.file) return { error: "invalidAsset" } as const;
  const { id, file, size } = parsed.data;
  const destination = getUploadDestination(id, file);
  if (!destination) return { error: "invalidAsset" } as const;
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!blobStorageEnabled() || !token) return { error: "uploadUnavailable" } as const;
  try {
    const result = await db.$transaction<
      { error: "alreadyPresent" } | { grantId: string; pathname: string; clientToken: string }
    >(async (tx) => {
      await lockOfficialAssets(tx, id);
      if ((await listOfficialBlobFiles(destination.blobPath, token)).has(destination.blobPath)) {
        await reconcilePublishedAsset(tx, id, file, actor.id);
        return { error: "alreadyPresent" } as const;
      }
      const grant = await logAdminAction({
        actorId: actor.id, action: officialActions.prepare, targetType: officialTargetType, targetId: id, metadata: { file, size },
      }, tx);
      const pathname = `official-admin-staging/${grant.id}/${file}`;
      const clientToken = await generateClientTokenFromReadWriteToken({
        token, pathname, allowedContentTypes: [destination.type], maximumSizeInBytes: size,
        validUntil: Date.now() + officialUploadLifetime, addRandomSuffix: false, allowOverwrite: false, ttlDays: 1,
      });
      return { grantId: grant.id, pathname, clientToken } as const;
    }, { timeout: 30_000 });
    if ("error" in result) refreshCatalog();
    return result;
  } catch {
    return { error: "uploadFailed" } as const;
  }
}

export async function publishOfficialAsset(input: unknown) {
  const actor = await requirePermission("exams");
  const parsed = uploadGrant.safeParse(input);
  if (!parsed.success || parsed.data.originalName !== parsed.data.file) return { error: "invalidAsset" } as const;
  const { id, file, size, grantId } = parsed.data;
  const destination = getUploadDestination(id, file);
  if (!destination) return { error: "invalidAsset" } as const;
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!blobStorageEnabled() || !token) return { error: "uploadUnavailable" } as const;
  const grant = await db.adminAuditLog.findFirst({
    where: {
      id: grantId, actorId: actor.id, action: officialActions.prepare, targetType: officialTargetType, targetId: id,
      createdAt: { gte: new Date(Date.now() - officialUploadLifetime) },
    },
    select: { metadata: true },
  });
  const metadata = uploadDetails.omit({ id: true }).safeParse(grant?.metadata);
  if (!metadata.success || metadata.data.file !== file || metadata.data.size !== size) return { error: "invalidAsset" } as const;
  const pathname = `official-admin-staging/${grantId}/${file}`;
  try {
    const reservation = await db.$transaction(async (tx) => {
      await lockOfficialAssets(tx, id);
      const files = await listOfficialBlobFiles(`official/${id}/`, token);
      if (files.has(destination.blobPath)) {
        await reconcilePublishedAsset(tx, id, file, actor.id);
        return { error: "alreadyPresent" } as const;
      }
      const staged = await get(pathname, { token, access: "private", useCache: false, headers: { range: "bytes=0-7" } });
      if (!staged?.stream) return { error: "invalidAsset" } as const;
      const reader = staged.stream.getReader();
      const prefix = new Uint8Array(8);
      let length = 0;
      try {
        while (length < prefix.length) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = value.subarray(0, prefix.length - length);
          prefix.set(chunk, length);
          length += chunk.length;
        }
      } finally {
        await reader.cancel();
      }
      const rangeSize = /\/(\d+)$/.exec(staged.headers.get("content-range") ?? "")?.[1];
      const actualSize = rangeSize ? Number(rangeSize) : staged.blob.size;
      if (actualSize !== size || staged.blob.contentType !== destination.type || !isExpectedSignature(destination.type, prefix.subarray(0, length))) {
        return { error: "invalidAsset" } as const;
      }
      return logAdminAction({
        actorId: actor.id, action: officialActions.intent, targetType: officialTargetType, targetId: id, metadata: { file, size, grantId },
      }, tx);
    }, { timeout: 30_000 });
    if ("error" in reservation) {
      if (reservation.error === "alreadyPresent") {
        await del(pathname, { token }).catch(() => undefined);
        refreshCatalog();
      }
      return reservation;
    }
    const result = await db.$transaction(async (tx) => {
      await lockOfficialAssets(tx, id);
      const files = await listOfficialBlobFiles(`official/${id}/`, token);
      if (files.has(destination.blobPath)) {
        await reconcilePublishedAsset(tx, id, file, actor.id);
        return { error: "alreadyPresent" } as const;
      }
      if ((await latestUploadIntent(tx, id, file))?.id !== reservation.id) return { error: "uploadFailed" } as const;
      files.add(destination.blobPath);
      if (hasAllOfficialAssets(id, files)) await markBlobReady(tx, id);
      await logAdminAction({
        actorId: actor.id, action: officialActions.upload, targetType: officialTargetType, targetId: id, metadata: { file, size, grantId },
      }, tx);
      await copy(pathname, destination.blobPath, {
        token, access: "private", contentType: destination.type, addRandomSuffix: false, allowOverwrite: false,
      });
      return { success: true } as const;
    }, { timeout: 30_000 });
    if (result.error !== "uploadFailed") await del(pathname, { token }).catch(() => undefined);
    refreshCatalog();
    return result;
  } catch {
    return { error: "uploadFailed" } as const;
  }
}
