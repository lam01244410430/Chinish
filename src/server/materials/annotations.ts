import "server-only";

import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  HIGHLIGHT_COLORS,
  MAX_ANNOTATION_RESPONSE_BYTES,
  MAX_OPS_PER_REQUEST,
  MAX_PAGE_ANNOTATION_BYTES,
  MAX_STROKES_PER_PAGE,
  PEN_COLORS,
  STROKE_ID_PATTERN,
  type Stroke,
} from "@/lib/material-annotations";
import { ApiError, badRequest, notFound } from "@/server/errors";
import { db } from "@/server/db";

const strokeSchema = z.object({
  id: z.string().regex(STROKE_ID_PATTERN),
  tool: z.enum(["pen", "highlighter"]),
  color: z.string(),
  width: z.number().finite().min(0.0005).max(0.05),
  points: z.array(z.number().finite().min(0).max(1))
    .min(2)
    .max(4000)
    .refine((points) => points.length % 2 === 0)
    .refine((points) => points.every((point) => Math.abs(point * 10000 - Math.round(point * 10000)) < 1e-7)),
}).strict().superRefine((stroke, context) => {
  const colors = stroke.tool === "pen" ? PEN_COLORS : HIGHLIGHT_COLORS;
  if (!colors.includes(stroke.color as never)) {
    context.addIssue({ code: "custom", path: ["color"], message: "Invalid color for tool" });
  }
});

const patchSchema = z.object({
  add: z.array(strokeSchema),
  remove: z.array(z.string().regex(STROKE_ID_PATTERN)),
}).strict().superRefine((value, context) => {
  const count = value.add.length + value.remove.length;
  if (count < 1 || count > MAX_OPS_PER_REQUEST) {
    context.addIssue({ code: "custom", message: "Invalid operation count" });
  }
});

export type MaterialAnnotationPage = {
  page: number;
  version: number;
  strokes: Stroke[];
};

export type MaterialAnnotationPageResult = {
  pages: MaterialAnnotationPage[];
  nextPage: number | null;
};

export async function getMaterialAnnotations(
  ownerId: string,
  materialId: string,
  after = 0,
): Promise<MaterialAnnotationPageResult> {
  const material = await db.material.findFirst({
    where: { id: materialId, ownerId },
    select: { id: true },
  });
  if (!material) throw notFound("Material");

  const rows = await db.materialAnnotation.findMany({
    where: { materialId, page: { gt: after } },
    orderBy: { page: "asc" },
    take: 16,
  });
  const pages: MaterialAnnotationPage[] = [];
  let responseBytes = 0;
  for (const row of rows) {
    const strokes = row.strokes as Stroke[];
    const pageBytes = JSON.stringify(strokes).length;
    if (pages.length > 0 && responseBytes + pageBytes > MAX_ANNOTATION_RESPONSE_BYTES) break;
    pages.push({ page: row.page, version: row.version, strokes });
    responseBytes += pageBytes;
  }

  const lastPage = pages.at(-1)?.page;
  const hasMoreRows = lastPage !== undefined && (
    pages.length < rows.length ||
    Boolean(await db.materialAnnotation.findFirst({
      where: { materialId, page: { gt: lastPage } },
      select: { page: true },
    }))
  );
  return { pages, nextPage: hasMoreRows ? lastPage : null };
}

export async function patchMaterialAnnotations(
  ownerId: string,
  materialId: string,
  page: number,
  rawValue: unknown,
): Promise<{ version: number }> {
  const material = await db.material.findFirst({
    where: { id: materialId, ownerId },
    select: { id: true, pageCount: true },
  });
  if (!material) throw notFound("Material");
  if (!Number.isInteger(page) || page < 1 || page > material.pageCount) {
    throw badRequest("Invalid annotation page");
  }
  const operations = patchSchema.parse(rawValue);

  return db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT "id"
      FROM "material"
      WHERE "id" = ${materialId} AND "owner_id" = ${ownerId}
      FOR UPDATE
    `);
    if (!locked.length) throw notFound("Material");

    const key = { materialId_page: { materialId, page } };
    const existing = await tx.materialAnnotation.findUnique({ where: key });
    const strokes = existing ? [...(existing.strokes as Stroke[])] : [];
    const removed = new Set(operations.remove);
    const next = strokes.filter((stroke) => !removed.has(stroke.id));

    for (const stroke of operations.add) {
      const index = next.findIndex((item) => item.id === stroke.id);
      if (index === -1) next.push(stroke);
      else next[index] = stroke;
    }

    if (next.length > MAX_STROKES_PER_PAGE) {
      throw new ApiError(409, "too_many_strokes", "Too many strokes on this page");
    }
    if (JSON.stringify(next).length > MAX_PAGE_ANNOTATION_BYTES) {
      throw new ApiError(413, "too_large", "Page annotations are too large");
    }
    if (!next.length) {
      if (existing) await tx.materialAnnotation.delete({ where: key });
      return { version: 0 };
    }

    const version = (existing?.version ?? 0) + 1;
    await tx.materialAnnotation.upsert({
      where: key,
      create: { materialId, page, strokes: next, version },
      update: { strokes: next, version },
    });
    return { version };
  });
}
