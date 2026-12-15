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
