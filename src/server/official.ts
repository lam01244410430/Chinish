import { existsSync } from "node:fs";
import path from "node:path";
import manifest from "../../data/official-papers.json";
import type { ExamKeys, ExamPaper, SheetType } from "./exam-gen";
import type { ExamStandard, SectionKind } from "./exam-spec";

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

const find = (id: string) => PAPERS.find((p) => p.id === id);
// The installer writes the recording last, after the page images.
const installed = (id: string) => existsSync(path.join(officialDir(), id, "audio.mp3"));

export function listOfficialPapers() {
  return PAPERS.map((p) => ({
    id: p.id,
    standard: p.standard as ExamStandard,
    level: p.level,
    title: p.title,
    sourcePage: p.source.page,
    sections: p.sections.map((s) => ({ kind: s.kind as SectionKind, questions: s.items.length, minutes: s.minutes })),
    available: installed(p.id),
  }));
}

export function officialExam(id: string): { standard: string; level: number; paper: ExamPaper; keys: ExamKeys } | null {
  const p = find(id);
  if (!p || !installed(id)) return null;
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

/** Path of one paper file, or null when the name is not one this module serves. */
export function officialFile(id: string, file: string): { path: string; type: string; afterExam: boolean } | null {
  if (!find(id) || !FILE.test(file)) return null;
  return { path: path.join(officialDir(), id, file), type: file.endsWith(".mp3") ? "audio/mpeg" : "image/png", afterExam: file.startsWith("after-") };
}
