// Recognition ported from mobile/www/handwriting.js at 7dd6641.
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const sampleCount = 5;

export type InkPoint = [number, number];
export type HandwritingTemplates = Record<number, [hanzi: string, encodedStroke: string][]>;

function resample(points: InkPoint[]): InkPoint[] {
  const lengths = [0];
  for (let index = 1; index < points.length; index++) {
    const prev = points[index - 1]!;
    const point = points[index]!;
    lengths.push(lengths[index - 1]! + Math.hypot(point[0] - prev[0], point[1] - prev[1]));
  }
  const total = lengths[lengths.length - 1]!;
  if (!total) return Array.from({ length: sampleCount }, () => points[0]!);
  let to = 1;
  return Array.from({ length: sampleCount }, (_, index) => {
    const target = total * index / (sampleCount - 1);
    while (lengths[to]! < target) to++;
    const from = to - 1;
    const portion = (target - lengths[from]!) / (lengths[to]! - lengths[from]! || 1);
    return [points[from]![0] + portion * (points[to]![0] - points[from]![0]),
      points[from]![1] + portion * (points[to]![1] - points[from]![1])];
  });
}

export function recognizeHandwriting(strokes: InkPoint[][], templates: HandwritingTemplates, limit = 8): string[] {
  const models = templates[strokes.length];
  if (!models?.length || strokes.some((stroke) => !stroke.length)) return [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of strokes.flat()) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const width = maxX - minX;
  const height = maxY - minY;
  const scale = Math.max(width, height, 1);
  const input = strokes.flatMap((stroke) => resample(stroke).flatMap(([x, y]) => [
    Math.round(63 * (x - minX + (scale - width) / 2) / scale),
    Math.round(63 * (y - minY + (scale - height) / 2) / scale),
  ]));
  return models.map(([hanzi, encoded]) => {
    let score = 0;
    for (let index = 0; index < input.length; index++) {
      const delta = input[index]! - alphabet.indexOf(encoded.charAt(index));
      score += delta * delta;
    }
    return { hanzi, score };
  }).sort((a, b) => a.score - b.score).slice(0, limit).map(({ hanzi }) => hanzi);
}
