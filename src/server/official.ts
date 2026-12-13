import { existsSync } from "node:fs";
import path from "node:path";
import { get } from "@vercel/blob";
import manifest from "../../data/official-papers.json";
import type { ExamKeys, ExamPaper, SheetType } from "./exam-gen";
import type { ExamStandard, SectionKind } from "./exam-spec";
import { db } from "./db";

/**
 * Official HSK papers published by Chinese Testing International on chinesetest.cn.
 * The papers and recordings are shown as published and are not part of this repository:
 * scripts/fetch-official-papers.sh downloads them into data/official (or OFFICIAL_PAPERS_DIR). Only the answer sheet
 * (question numbers, field types, answer key) is kept here, in data/official-papers.json.
 */
type Item = { n: number; t: string; letters?: string; key?: string; ref?: string };
type OfficialPaper = {
  id: string;
  standard: string;
  level: number;
  title: string;
  source: { page: string };
  pages: number;
  afterPages: number;
  sections: { kind: string; minutes: number; items: Item[] }[];
};

const PAPERS = manifest as OfficialPaper[];
const officialDir = () => path.resolve(process.env.OFFICIAL_PAPERS_DIR ?? path.join(process.cwd(), "data", "official"));
export const blobStorageEnabled = () => !process.env.OFFICIAL_PAPERS_DIR && Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);

const find = (id: string) => PAPERS.find((p) => p.id === id);
let installedIdsCache: { expires: number; ids: Promise<Set<string>> } | null = null;

export async function installedIds(): Promise<Set<string>> {
  if (!blobStorageEnabled()) {
    // The installer writes the recording last, after the page images.
    return new Set(PAPERS.filter((p) => existsSync(path.join(officialDir(), p.id, "audio.mp3"))).map((p) => p.id));
  }
  if (installedIdsCache && installedIdsCache.expires > Date.now()) return installedIdsCache.ids;
  const ids = get("official/installed.json", { access: "private" })
    .then(async (result) => {
      if (!result) return new Set<string>();
      const marker = JSON.parse(await new Response(result.stream).text()) as { ids?: unknown };
      return new Set(Array.isArray(marker.ids) ? marker.ids.filter((id): id is string => typeof id === "string") : []);
    })
    .catch(() => new Set<string>());
  installedIdsCache = { expires: Date.now() + 5 * 60 * 1000, ids };
  return ids;
}

export function officialPaperCatalog() {
  return PAPERS.map((p) => ({
    id: p.id,
    standard: p.standard as ExamStandard,
    level: p.level,
    title: p.title,
    sourcePage: p.source.page,
    sections: p.sections.map((s) => ({ kind: s.kind as SectionKind, questions: s.items.length, minutes: s.minutes })),
  }));
}

function isAvailable(id: string, installed: Set<string>, override?: { enabled: boolean; blobReady: boolean } | null) {
  return override?.enabled !== false && (installed.has(id) || (blobStorageEnabled() && override?.blobReady === true));
}

export async function officialPaperAvailability() {
  const [installed, overrides] = await Promise.all([installedIds(), db.officialPaperOverride.findMany()]);
  const byId = new Map(overrides.map((row) => [row.paperId, row]));
  return officialPaperCatalog().map((p) => ({
    ...p,
    enabled: byId.get(p.id)?.enabled !== false,
    available: isAvailable(p.id, installed, byId.get(p.id)),
  }));
}

export async function listOfficialPapers() {
  return (await officialPaperAvailability()).filter((p) => p.enabled);
}

export async function officialExam(id: string): Promise<{ standard: string; level: number; paper: ExamPaper; keys: ExamKeys } | null> {
  const p = find(id);
  if (!p) return null;
  const [installed, override] = await Promise.all([installedIds(), db.officialPaperOverride.findUnique({ where: { paperId: id } })]);
  if (!isAvailable(id, installed, override)) return null;
  const keys: ExamKeys = {};
  const sections = p.sections.map((s) => ({
    kind: s.kind as SectionKind,
    minutes: s.minutes,
    items: s.items.map((q) => {
      if (q.key) keys[q.n] = q.key;
      return { number: q.n, type: "w_essay" as const, sheet: q.t as SheetType, ...(q.letters ? { letters: q.letters } : {}) };
    }),
  }));
  return {
    standard: p.standard,
    level: p.level,
    paper: { sections, official: { id: p.id, title: p.title, pages: p.pages, afterPages: p.afterPages, sourcePage: p.source.page } },
    keys,
  };
}

/** Sample answers the publisher gives for writing tasks, shown after submission; they are not used for grading. */
export function referenceAnswers(id: string): Record<string, string> {
  const refs: Record<string, string> = {};
  for (const s of find(id)?.sections ?? []) for (const q of s.items) if (q.ref) refs[q.n] = q.ref;
  return refs;
}

const FILE = /^(?:page-\d{2}\.png|after-\d{2}\.png|audio\.mp3)$/;

export function expectedOfficialFiles(id: string): string[] {
  const paper = find(id);
  if (!paper) return [];
  const names = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}-${String(i + 1).padStart(2, "0")}.png`);
  return [...names("page", paper.pages), "audio.mp3", ...names("after", paper.afterPages)];
}

/** Path of one paper file, or null when the name is not one this module serves. */
export function officialFile(id: string, file: string): { path: string; blobPath: string; type: string; afterExam: boolean } | null {
  if (!find(id) || !FILE.test(file)) return null;
  return {
    path: path.join(officialDir(), id, file),
    blobPath: `official/${id}/${file}`,
    type: file.endsWith(".mp3") ? "audio/mpeg" : "image/png",
    afterExam: file.startsWith("after-"),
  };
}
