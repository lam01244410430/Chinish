import { createReadStream } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { get, put } from "@vercel/blob";
import manifest from "../data/official-papers.json";

type Paper = { id: string; pages: number };
const papers = manifest as Paper[];
const sourceDir = path.resolve(process.env.OFFICIAL_PAPERS_DIR ?? path.join(process.cwd(), "data", "official"));
const concurrency = 4;

async function installedIds(token: string): Promise<Set<string>> {
  const result = await get("official/installed.json", { access: "private", token, useCache: false });
  if (!result) return new Set();
  const marker = JSON.parse(await new Response(result.stream).text()) as { ids?: unknown };
  return new Set(Array.isArray(marker.ids) ? marker.ids.filter((id): id is string => typeof id === "string") : []);
}

async function uploadPaper(paper: Paper, token: string): Promise<boolean> {
  const dir = path.join(sourceDir, paper.id);
  let files: string[];
  try {
    files = await readdir(dir);
  } catch {
    console.log(`${paper.id}: skipped (paper directory missing)`);
    return false;
  }

  const pages = files.filter((file) => /^page-\d{2}\.png$/.test(file)).sort();
  const afterPages = files.filter((file) => /^after-\d{2}\.png$/.test(file)).sort();
  const audio = path.join(dir, "audio.mp3");
  const missingPages = Array.from({ length: paper.pages }, (_, i) => `page-${String(i + 1).padStart(2, "0")}.png`)
    .filter((file) => !files.includes(file));
  if (!files.includes("audio.mp3") || missingPages.length) {
    console.log(`${paper.id}: skipped (missing ${!files.includes("audio.mp3") ? "audio.mp3" : missingPages.join(", ")})`);
    return false;
  }

  for (const file of [...pages, ...afterPages]) {
    const contentType = file.endsWith(".png") ? "image/png" : "application/octet-stream";
    await put(`official/${paper.id}/${file}`, await readFile(path.join(dir, file)), {
      access: "private",
      token,
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType,
    });
  }
  await put(`official/${paper.id}/audio.mp3`, createReadStream(audio), {
    access: "private",
    token,
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "audio/mpeg",
    multipart: true,
  });
  console.log(`${paper.id}: uploaded (${pages.length} pages, ${afterPages.length} after pages, audio)`);
  return true;
}

async function main() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error("BLOB_READ_WRITE_TOKEN is required");
  const uploaded = new Set<string>();
  const failed = new Set<string>();
  let next = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < papers.length) {
      const paper = papers[next++]!;
      try {
        if (await uploadPaper(paper, token)) uploaded.add(paper.id);
        else failed.add(paper.id);
      } catch (error) {
        failed.add(paper.id);
        console.error(`${paper.id}: upload failed (${error instanceof Error ? error.message : "unknown error"})`);
      }
    }
  }));
  if (failed.size) console.error(`not uploaded: ${[...failed].join(", ")}`);
  if (uploaded.size === 0) {
    console.error("No papers uploaded; installed marker unchanged");
    process.exitCode = 1;
    return;
  }
  const existing = await installedIds(token);
  const ids = papers.map((paper) => paper.id).filter((id) => existing.has(id) || uploaded.has(id));
  await put("official/installed.json", JSON.stringify({ ids }), {
    access: "private",
    token,
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
  console.log(`installed marker: ${ids.length}/${papers.length} papers (${uploaded.size} uploaded this run)`);
  if (failed.size) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Upload failed");
  process.exitCode = 1;
});
