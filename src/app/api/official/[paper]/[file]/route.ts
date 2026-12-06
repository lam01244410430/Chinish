import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { get } from "@vercel/blob";
import { currentUserId } from "@/server/auth";
import { db } from "@/server/db";
import { blobStorageEnabled, officialFile } from "@/server/official";

const missing = () => Response.json({ error: { code: "not_found", message: "No such file" } }, { status: 404 });

/** Pages and recording of an official paper. The transcript and key pages open once the user has handed in that paper. */
export async function GET(req: Request, { params }: { params: Promise<{ paper: string; file: string }> }) {
  const { paper, file } = await params;
  const found = officialFile(paper, file);
  if (!found) return missing();
  if (found.afterExam) {
    const userId = await currentUserId();
    const done = userId && (await db.examAttempt.findFirst({
      where: { userId, origin: "official", submittedAt: { not: null }, paper: { path: ["official", "id"], equals: paper } },
      select: { id: true },
    }));
    if (!done) return Response.json({ error: { code: "forbidden", message: "Hand in the paper first" } }, { status: 403 });
  }
  const headers: Record<string, string> = {
    "content-type": found.type,
    "accept-ranges": "bytes",
    "cache-control": found.afterExam ? "private, no-store" : "public, max-age=86400",
  };
  if (blobStorageEnabled()) {
    const rangeHeader = req.headers.get("range");
    const result = await get(found.blobPath, { access: "private", headers: rangeHeader ? { range: rangeHeader } : undefined });
    if (!result) return missing();
    const contentLength = result.headers.get("content-length");
    const contentRange = result.headers.get("content-range");
    if (contentLength) headers["content-length"] = contentLength;
    if (contentRange) headers["content-range"] = contentRange;
    return new Response(result.stream, { status: contentRange ? 206 : result.statusCode, headers });
  }
  const size = await stat(found.path).then((s) => s.size, () => -1);
  if (size < 0) return missing();

  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    // "a-b", "a-" or "-n" (the last n bytes); browsers seek in the recording this way.
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    const body = Readable.toWeb(createReadStream(found.path, { start, end })) as ReadableStream;
    return new Response(body, { status: 206, headers: { ...headers, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  return new Response(Readable.toWeb(createReadStream(found.path)) as ReadableStream, { headers: { ...headers, "content-length": String(size) } });
}
