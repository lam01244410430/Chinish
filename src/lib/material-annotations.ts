export type StrokeTool = "pen" | "highlighter";

export type Stroke = {
  id: string;
  tool: StrokeTool;
  color: string;
  width: number;
  points: number[];
};

export const STROKE_ID_PATTERN = /^[A-Za-z0-9_-]{8,32}$/;
export const PEN_COLORS = ["#111827", "#dc2626", "#2563eb", "#16a34a"] as const;
export const HIGHLIGHT_COLORS = ["#facc15", "#4ade80", "#60a5fa"] as const;
export const MAX_STROKES_PER_PAGE = 2000;
export const MAX_PAGE_ANNOTATION_BYTES = 512 * 1024;
export const MAX_ANNOTATION_RESPONSE_BYTES = 3_000_000;
export const MAX_OPS_PER_REQUEST = 200;

export function eraserSegmentFromPoint(
  lastPoint: [number, number] | undefined,
  point: [number, number],
): { lastPoint: [number, number] | undefined; segment: [number, number, number, number] | undefined } {
  if (point[0] < 0 || point[0] > 1 || point[1] < 0 || point[1] > 1) {
    return { lastPoint: undefined, segment: undefined };
  }

  const nextPoint: [number, number] = [
    Math.round(point[0] * 10000) / 10000,
    Math.round(point[1] * 10000) / 10000,
  ];
  const start = lastPoint ?? nextPoint;
  return {
    lastPoint: nextPoint,
    segment: [start[0], start[1], nextPoint[0], nextPoint[1]],
  };
}

export function pointToSegmentDistance(
  pointX: number,
  pointY: number,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
): number {
  const deltaX = endX - startX;
  const deltaY = endY - startY;
  const lengthSquared = deltaX * deltaX + deltaY * deltaY;
  if (lengthSquared === 0) return Math.hypot(pointX - startX, pointY - startY);
  const ratio = Math.max(0, Math.min(1, ((pointX - startX) * deltaX + (pointY - startY) * deltaY) / lengthSquared));
  return Math.hypot(pointX - (startX + ratio * deltaX), pointY - (startY + ratio * deltaY));
}

export function segmentToSegmentDistance(
  firstX0: number,
  firstY0: number,
  firstX1: number,
  firstY1: number,
  secondX0: number,
  secondY0: number,
  secondX1: number,
  secondY1: number,
): number {
  const firstDeltaX = firstX1 - firstX0;
  const firstDeltaY = firstY1 - firstY0;
  const secondDeltaX = secondX1 - secondX0;
  const secondDeltaY = secondY1 - secondY0;
  const betweenX = secondX0 - firstX0;
  const betweenY = secondY0 - firstY0;
  const denominator = firstDeltaX * secondDeltaY - firstDeltaY * secondDeltaX;
  if (denominator !== 0) {
    const firstRatio = (betweenX * secondDeltaY - betweenY * secondDeltaX) / denominator;
    const secondRatio = (betweenX * firstDeltaY - betweenY * firstDeltaX) / denominator;
    if (firstRatio >= 0 && firstRatio <= 1 && secondRatio >= 0 && secondRatio <= 1) return 0;
  }

  return Math.min(
    pointToSegmentDistance(firstX0, firstY0, secondX0, secondY0, secondX1, secondY1),
    pointToSegmentDistance(firstX1, firstY1, secondX0, secondY0, secondX1, secondY1),
    pointToSegmentDistance(secondX0, secondY0, firstX0, firstY0, firstX1, firstY1),
    pointToSegmentDistance(secondX1, secondY1, firstX0, firstY0, firstX1, firstY1),
  );
}

export function strokeHitBySegment(stroke: Stroke, x0: number, y0: number, x1: number, y1: number): boolean {
  for (let index = 0; index + 3 < stroke.points.length; index += 2) {
    if (segmentToSegmentDistance(
      x0,
      y0,
      x1,
      y1,
      stroke.points[index]!,
      stroke.points[index + 1]!,
      stroke.points[index + 2]!,
      stroke.points[index + 3]!,
    ) <= 0.012) return true;
  }
  return false;
}
