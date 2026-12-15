import "server-only";

import { z } from "zod";
import { MAX_FILE_BYTES, MAX_MATERIALS } from "@/lib/materials";
import { ApiError, badRequest, notFound } from "@/server/errors";
import { db } from "@/server/db";

export const createMaterialInputSchema = z.object({
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  fileName: z.string().min(5).max(255).regex(/\.pdf$/i),
  sizeBytes: z.number().int().min(1).max(MAX_FILE_BYTES),
  pageCount: z.number().int().min(1).max(5000),
}).strict();

const materialSelect = {
  id: true,
  sha256: true,
  title: true,
  fileName: true,
  sizeBytes: true,
  pageCount: true,
  lastPage: true,
  updatedAt: true,
} as const;

export type MaterialDto = {
  id: string;
  sha256: string;
  title: string;
  fileName: string;
  sizeBytes: number;
  pageCount: number;
  lastPage: number;
  updatedAt: Date;
};

function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "P2002");
}

export async function createMaterial(ownerId: string, value: unknown): Promise<{ material: MaterialDto; status: 200 | 201 }> {
  const input = createMaterialInputSchema.parse(value);
  const title = input.fileName.slice(0, -4).trim();
  if (!title || title.length > 200) throw badRequest("Invalid PDF title");
  const where = { ownerId_sha256: { ownerId, sha256: input.sha256 } };
  const data = { fileName: input.fileName, sizeBytes: input.sizeBytes, pageCount: input.pageCount };

  try {
    return await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "user" WHERE id = ${ownerId} FOR UPDATE`;
      const existing = await tx.material.findUnique({ where, select: { id: true } });
      if (existing) {
        const material = await tx.material.upsert({
          where,
          create: { ownerId, sha256: input.sha256, title, ...data },
          update: data,
          select: materialSelect,
        });
        return { material, status: 200 as const };
      }

      if (await tx.material.count({ where: { ownerId } }) >= MAX_MATERIALS) {
        throw new ApiError(409, "too_many", "Material limit reached");
      }
      const material = await tx.material.upsert({
        where,
        create: { ownerId, sha256: input.sha256, title, ...data },
        update: data,
        select: materialSelect,
      });
      return { material, status: 201 as const };
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const material = await db.material.findUnique({ where, select: materialSelect });
    if (material) return { material, status: 200 };
    throw error;
  }
}

export async function listMaterials(ownerId: string): Promise<MaterialDto[]> {
  return db.material.findMany({
    where: { ownerId },
    orderBy: { updatedAt: "desc" },
    select: materialSelect,
  });
}

export async function getOwnedMaterial(ownerId: string, id: string): Promise<MaterialDto> {
  const material = await db.material.findFirst({ where: { id, ownerId }, select: materialSelect });
  if (!material) throw notFound("Material");
  return material;
}

export async function updateMaterialProgress(ownerId: string, id: string, page: number): Promise<void> {
  const material = await db.material.findFirst({ where: { id, ownerId }, select: { id: true, pageCount: true } });
  if (!material) throw notFound("Material");
  if (!Number.isInteger(page) || page < 1 || page > material.pageCount) throw badRequest("Invalid page");
  await db.material.update({ where: { id: material.id }, data: { lastPage: page } });
}

export async function deleteMaterial(ownerId: string, id: string): Promise<void> {
  const deleted = await db.material.deleteMany({ where: { id, ownerId } });
  if (!deleted.count) throw notFound("Material");
}
