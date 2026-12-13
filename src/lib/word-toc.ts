export interface WordTocEntry {
  key: string;
  targetId: string;
  label: string;
}

export function buildWordTocEntries(
  vocabularyLabel: string,
  posEntries: readonly WordTocEntry[],
  remainingEntries: readonly WordTocEntry[],
  { classifiers, report }: { classifiers?: string; report?: string } = {},
): WordTocEntry[] {
  const sections = [...remainingEntries];
  if (classifiers) {
    const nextSection = sections.findIndex(({ key }) => ["usage", "related", "contributions"].includes(key));
    sections.splice(nextSection < 0 ? sections.length : nextSection, 0, {
      key: "classifiers", targetId: "classifiers", label: classifiers,
    });
  }
  if (report && sections.some(({ key }) => key === "contributions")) {
    sections.push({ key: "report-error", targetId: "contributions", label: report });
  }
  return [
    { key: "vocabulary", targetId: "vocabulary", label: vocabularyLabel },
    ...posEntries,
    ...sections,
  ];
}

export function wordTocHref(entry: WordTocEntry, entries: readonly WordTocEntry[]): string {
  const firstEntryForTarget = entries.find((candidate) => candidate.targetId === entry.targetId);
  return `#${firstEntryForTarget?.key === entry.key ? entry.targetId : entry.key}`;
}
