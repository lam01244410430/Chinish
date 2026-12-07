export interface WordTocEntry {
  key: string;
  targetId: string;
  label: string;
}

export function buildWordTocEntries(
  vocabularyLabel: string,
  posEntries: readonly WordTocEntry[],
  remainingEntries: readonly WordTocEntry[],
): WordTocEntry[] {
  return [
    { key: "vocabulary", targetId: "vocabulary", label: vocabularyLabel },
    ...posEntries,
    ...remainingEntries,
  ];
}

export function wordTocHref(entry: WordTocEntry, entries: readonly WordTocEntry[]): string {
  const firstEntryForTarget = entries.find((candidate) => candidate.targetId === entry.targetId);
  return `#${firstEntryForTarget?.key === entry.key ? entry.targetId : entry.key}`;
}
