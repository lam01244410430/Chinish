import { createHash } from "node:crypto";

export const keyOf = (entry: { trad: string; simp: string; pinyin: string }) =>
  `${entry.trad}|${entry.simp}[${entry.pinyin}]`;

export const idOf = (key: string) => createHash("sha1").update(key).digest("hex").slice(0, 16);
