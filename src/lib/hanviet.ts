import readings from "../data/hanviet.json";

type ReadingIndex = {
  star: Record<string, string>;
  exact: Record<string, string>;
  base: Record<string, string>;
};

export function hanVietReading(traditional: string, pinyinNumbered: string): string | null {
  const readingIndex = readings as ReadingIndex;
  const chars = [...traditional];
  const syllables = pinyinNumbered.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (chars.length === 0 || chars.length !== syllables.length) return null;

  const result: string[] = [];
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index]!;
    const syllable = syllables[index]!;
    const reading = readingIndex.star[char]
      ?? readingIndex.exact[`${char}|${syllable}`]
      ?? (syllable.endsWith("5") ? readingIndex.base[`${char}|${syllable.slice(0, -1)}`] : null);
    if (!reading) return null;
    result.push(reading);
  }

  return result.join(" ");
}
