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

// Feature vector for a stroke set, normalised into one 64x64 box.
function inputVector(strokes: InkPoint[][]): number[] {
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
  return strokes.flatMap((stroke) => resample(stroke).flatMap(([x, y]) => [
    Math.round(63 * (x - minX + (scale - width) / 2) / scale),
    Math.round(63 * (y - minY + (scale - height) / 2) / scale),
  ]));
}

// Stretched feature vector: each axis fills the 64x64 box on its own, so a
// character drawn wider (or taller) than its template scores the same as one
// drawn square. Used only to compare segmentations (see below); the uniform
// inputVector above is the proven single-character path and stays untouched.
function inputVectorStretched(strokes: InkPoint[][]): number[] {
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
  const scaleX = Math.max(maxX - minX, 1);
  const scaleY = Math.max(maxY - minY, 1);
  return strokes.flatMap((stroke) => resample(stroke).flatMap(([x, y]) => [
    Math.round(63 * (x - minX) / scaleX),
    Math.round(63 * (y - minY) / scaleY),
  ]));
}

// Templates scored against a stroke set, best first. Empty when the stroke
// count has no templates or a stroke is empty.
function scoreTemplates(strokes: InkPoint[][], templates: HandwritingTemplates, stretched = false): { hanzi: string; score: number }[] {
  const models = templates[strokes.length];
  if (!models?.length || strokes.some((stroke) => !stroke.length)) return [];
  const input = stretched ? inputVectorStretched(strokes) : inputVector(strokes);
  return models.map(([hanzi, encoded]) => {
    let score = 0;
    for (let index = 0; index < input.length; index++) {
      const delta = input[index]! - alphabet.indexOf(encoded.charAt(index));
      score += delta * delta;
    }
    return { hanzi, score };
  }).sort((a, b) => a.score - b.score);
}

export function recognizeHandwriting(strokes: InkPoint[][], templates: HandwritingTemplates, limit = 8): string[] {
  return scoreTemplates(strokes, templates).slice(0, limit).map(({ hanzi }) => hanzi);
}

// Mean squared error per feature of the best-matching template, or null when
// the stroke count has no templates. Calibrated 2026-12-11: well-drawn single
// characters score ~1-77, two characters drawn as one score ~92, so 80 is the
// "good match" cut used by the segmentation gate below.
function bestHandwritingScore(strokes: InkPoint[][], templates: HandwritingTemplates): number | null {
  const scored = scoreTemplates(strokes, templates);
  if (!scored.length) return null;
  return scored[0]!.score / (strokes.length * sampleCount * 2);
}

// Same, but aspect-free: used only to rank candidate segmentations against
// each other. A wide canvas stretches every drawn character horizontally, so
// under the uniform score a whole character can look worse than its parts
// (e.g. 你 drawn at a 2.7:1 canvas splits into 亻 | 尔, whose narrow parts
// match well). Stretching removes that systematic bias: the true characters
// match far better than a wrong split does.
function bestHandwritingScoreStretched(strokes: InkPoint[][], templates: HandwritingTemplates): number | null {
  const scored = scoreTemplates(strokes, templates, true);
  if (!scored.length) return null;
  return scored[0]!.score / (strokes.length * sampleCount * 2);
}

function strokeBounds(stroke: InkPoint[]): { minX: number; maxX: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  for (const [x] of stroke) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
  }
  return { minX, maxX };
}

// A new character starts clearly to the right of everything drawn so far.
// The 4% floor ignores the hairline gap inside one character (e.g. 人, whose
// second stroke starts ~3% of the ink width right of the first).
const NEW_CHARACTER_GAP = 0.04;
// A stroke set is "one character" when it matches a template well. Two
// characters written side by side match no single template well, so they are
// split — but only when the split itself matches well on every side, and the
// best-matching such segmentation is kept, so a single character with
// detached strokes (小, 川) or a two-part character (你 = 亻 + 尔) is never
// torn apart. Best-matching, not first-matching: a wrong split (e.g.
// 亻 | 尔好, whose second half happens to resemble 铷, or 亻 | 尔 | 好 on a
// wide canvas, whose narrow parts match well) loses to the true split
// (你 | 好) because the true groups match far better on average — compared
// with the aspect-free score, so a wide or tall canvas cannot bias the
// choice toward over-splitting. Admission (whole gate, per-group check)
// still uses the uniform score.
const GOOD_MATCH_MSE = 80;

export function segmentHandwritingStrokes(strokes: InkPoint[][], templates: HandwritingTemplates): InkPoint[][][] {
  if (strokes.length < 2) return strokes.length ? [strokes] : [];
  let minX = Infinity;
  let maxX = -Infinity;
  for (const stroke of strokes) {
    const bounds = strokeBounds(stroke);
    minX = Math.min(minX, bounds.minX);
    maxX = Math.max(maxX, bounds.maxX);
  }
  const totalWidth = maxX - minX;
  const boundaries: number[] = [];
  let seenMaxX = strokeBounds(strokes[0]!).maxX;
  for (let index = 1; index < strokes.length; index++) {
    const bounds = strokeBounds(strokes[index]!);
    if (bounds.minX > seenMaxX + NEW_CHARACTER_GAP * totalWidth) boundaries.push(index);
    seenMaxX = Math.max(seenMaxX, bounds.maxX);
  }
  if (!boundaries.length) return [strokes];
  const whole = bestHandwritingScore(strokes, templates);
  if (whole === null || whole <= GOOD_MATCH_MSE) return [strokes];
  // Try every subset of boundaries (capped at 32, so up to 5 boundaries are
  // fully enumerated) and keep the segmentation whose every group matches
  // well (uniform score) with the lowest stroke-weighted average error
  // (aspect-free score). A wrong split can verify by luck (dense template
  // space), but its groups match worse on average than the true characters.
  const subsets: number[][] = [[]];
  for (const boundary of boundaries) {
    for (const subset of [...subsets]) subsets.push([...subset, boundary]);
  }
  subsets.sort((a, b) => a.length - b.length);
  let best: { groups: InkPoint[][][]; average: number } | null = null;
  for (const subset of subsets.slice(1, 33)) {
    const groups: InkPoint[][][] = [];
    let start = 0;
    for (const boundary of subset) {
      groups.push(strokes.slice(start, boundary));
      start = boundary;
    }
    groups.push(strokes.slice(start));
    const scores = groups.map((group) => bestHandwritingScore(group, templates));
    if (scores.some((score) => score === null || score > GOOD_MATCH_MSE)) continue;
    const stretched = groups.map((group) => bestHandwritingScoreStretched(group, templates));
    if (stretched.some((score) => score === null)) continue;
    // The explicit generic pins the accumulator to number.
    const average = stretched.reduce<number>((sum, score, index) => sum + (score ?? 0) * groups[index]!.length, 0) / strokes.length;
    if (!best || average < best.average || (average === best.average && groups.length < best.groups.length)) {
      best = { groups, average };
    }
  }
  return best ? best.groups : [strokes];
}

export type HandwritingGroup = { strokes: InkPoint[][]; candidates: string[] };

export function recognizeHandwritingGroups(strokes: InkPoint[][], templates: HandwritingTemplates, limit = 8): HandwritingGroup[] {
  return segmentHandwritingStrokes(strokes, templates).map((group) => ({
    strokes: group,
    candidates: recognizeHandwriting(group, templates, limit),
  }));
}
