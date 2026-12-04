/**
 * Section structure of the written HSK papers: question counts and minutes per section.
 * HSK 2.0: test outlines on chinesetest.cn. HSK 3.0: covers of the official sample papers (Dec 2025).
 */
export type ExamStandard = "2.0" | "3.0";
export type SectionKind = "listening" | "reading" | "writing";
export type SectionSpec = { kind: SectionKind; questions: number; minutes: number };

const s = (kind: SectionKind, questions: number, minutes: number): SectionSpec => ({ kind, questions, minutes });

export const EXAM_SPECS: Record<ExamStandard, Record<number, SectionSpec[]>> = {
  "2.0": {
    1: [s("listening", 20, 15), s("reading", 20, 17)],
    2: [s("listening", 35, 25), s("reading", 25, 22)],
    3: [s("listening", 40, 35), s("reading", 30, 30), s("writing", 10, 15)],
    4: [s("listening", 45, 30), s("reading", 40, 40), s("writing", 15, 25)],
    5: [s("listening", 45, 30), s("reading", 45, 45), s("writing", 10, 40)],
    6: [s("listening", 50, 35), s("reading", 50, 50), s("writing", 1, 45)],
  },
  "3.0": {
    1: [s("listening", 20, 12), s("reading", 20, 20)],
    2: [s("listening", 25, 17), s("reading", 25, 25), s("writing", 10, 10)],
    3: [s("listening", 30, 23), s("reading", 30, 30), s("writing", 10, 20)],
    4: [s("listening", 32, 20), s("reading", 32, 30), s("writing", 6, 25)],
    5: [s("listening", 35, 25), s("reading", 35, 35), s("writing", 2, 40)],
    6: [s("listening", 40, 30), s("reading", 40, 40), s("writing", 2, 45)],
  },
};

export const examSpec = (standard: string, level: number): SectionSpec[] | null =>
  (EXAM_SPECS as Record<string, Record<number, SectionSpec[]>>)[standard]?.[level] ?? null;

/** Seconds the client may lag behind the server clock before an answer is refused. */
export const GRACE_SECONDS = 5;

/**
 * Where an attempt stands at `now`: sections run back to back and cannot be reopened.
 * `sectionStart` is when the current section began; `done` means the last section has run out.
 */
export function examClock(sections: { minutes: number }[], sectionIndex: number, sectionStart: Date, now: Date) {
  let index = sectionIndex;
  let start = sectionStart.getTime();
  while (index < sections.length) {
    const end = start + sections[index]!.minutes * 60_000;
    if (now.getTime() < end) return { done: false as const, sectionIndex: index, sectionStart: new Date(start), secondsLeft: Math.ceil((end - now.getTime()) / 1000) };
    start = end;
    index += 1;
  }
  return { done: true as const, sectionIndex: sections.length, sectionStart: new Date(start), secondsLeft: 0 };
}
