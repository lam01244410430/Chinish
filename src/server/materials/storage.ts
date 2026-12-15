import "server-only";

import { randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { del, get } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { UPLOAD_TOKEN_MS } from "./config";

export type MaterialUploadTarget =
  | { kind: "blob"; pathname: string; clientToken: string }
  | { kind: "local"; url: string };

export type MaterialRead = {
  stream: ReadableStream<Uint8Array> | null;
  size: number;
  contentType: string | null;
  statusCode: number;
  headers: Headers;
};

export type MaterialBytes = {
  bytes: Buffer | null;
  size: number;
  contentType: string | null;
};

export interface MaterialStorageBackend {
  readonly kind: "blob" | "local";
  createUploadTarget(storageKey: string, materialId: string, size: number, now: number): Promise<MaterialUploadTarget>;
  openRead(storageKey: string, range?: string | null): Promise<MaterialRead | null>;
  readAll(storageKey: string, maxBytes: number): Promise<MaterialBytes | null>;
  writeLocal(storageKey: string, body: ReadableStream<Uint8Array> | null, maxBytes: number): Promise<number>;
  delete(storageKey: string): Promise<void>;
}

export class MaterialUploadTooLargeError extends Error {}

export function materialBlobEnabled(): boolean {
  return !process.env.MATERIALS_DIR && Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export function newMaterialStorageKey(): string {
  return `materials/${randomBytes(16).toString("hex")}/${randomBytes(16).toString("hex")}.pdf`;
}

function localPath(storageKey: string): string {
  const root = path.resolve(process.env.MATERIALS_DIR ?? path.join(process.cwd(), ".data/materials"));
  const filePath = path.resolve(root, storageKey);
  if (!filePath.startsWith(`${root}${path.sep}`)) throw new Error("Invalid material storage key");
  return filePath;
}

function parseLocalRange(header: string | null | undefined, size: number): { start: number; end: number } | "invalid" | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!match || (!match[1] && !match[2])) return null;

  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || size === 0 || start >= size || start > end) return "invalid";
  return { start, end };
}

function missingBlob(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { status?: unknown; statusCode?: unknown; code?: unknown; message?: unknown };
  return value.status === 404 || value.statusCode === 404 || value.code === "blob_not_found"
    || (typeof value.message === "string" && /not found/i.test(value.message));
}

async function readAll(
  openRead: MaterialStorageBackend["openRead"],
  storageKey: string,
  maxBytes: number,
): Promise<MaterialBytes | null> {
  const result = await openRead(storageKey);
  if (!result) return null;
  if (result.size > maxBytes) {
    await result.stream?.cancel();
    return { bytes: null, size: result.size, contentType: result.contentType };
  }
  if (!result.stream) return { bytes: Buffer.alloc(0), size: 0, contentType: result.contentType };

  const reader = result.stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return { bytes: null, size, contentType: result.contentType };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return { bytes: Buffer.concat(chunks, size), size, contentType: result.contentType };
}

const localStorage: MaterialStorageBackend = {
  kind: "local",

  async createUploadTarget(_storageKey, materialId) {
    return { kind: "local", url: `/api/materials/${encodeURIComponent(materialId)}/content` };
  },

  async openRead(storageKey, range) {
    const filePath = localPath(storageKey);
    const file = await stat(filePath).catch((error: unknown) => {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return null;
      throw error;
    });
    if (!file) return null;
    const headers = new Headers({ "content-length": String(file.size) });
    const parsedRange = parseLocalRange(range, file.size);
    if (parsedRange === "invalid") {
      headers.set("content-range", `bytes */${file.size}`);
      return { stream: null, size: file.size, contentType: "application/pdf", statusCode: 416, headers };
    }
    if (parsedRange) {
      const length = parsedRange.end - parsedRange.start + 1;
      headers.set("content-range", `bytes ${parsedRange.start}-${parsedRange.end}/${file.size}`);
      headers.set("content-length", String(length));
      return {
        stream: Readable.toWeb(createReadStream(filePath, parsedRange)) as ReadableStream<Uint8Array>,
        size: file.size,
        contentType: "application/pdf",
        statusCode: 206,
        headers,
      };
    }
    return {
      stream: Readable.toWeb(createReadStream(filePath)) as ReadableStream<Uint8Array>,
      size: file.size,
      contentType: "application/pdf",
      statusCode: 200,
      headers,
    };
  },

  readAll(storageKey, maxBytes) {
    return readAll(this.openRead.bind(this), storageKey, maxBytes);
  },

  async writeLocal(storageKey, body, maxBytes) {
    if (!body) throw new Error("Missing upload body");
    const filePath = localPath(storageKey);
    await mkdir(path.dirname(filePath), { recursive: true });
    let size = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        size += chunk.byteLength;
        if (size > maxBytes) callback(new MaterialUploadTooLargeError());
        else callback(null, chunk);
      },
    });
    try {
      await pipeline(Readable.fromWeb(body), limit, createWriteStream(filePath, { flags: "w" }));
      return size;
    } catch (error) {
      await rm(filePath, { force: true });
      throw error;
    }
  },

  async delete(storageKey) {
    await rm(localPath(storageKey), { force: true });
  },
};

const blobStorage: MaterialStorageBackend = {
  kind: "blob",

  async createUploadTarget(storageKey, _materialId, size, now) {
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (!token) throw new Error("Blob storage is not configured");
    const clientToken = await generateClientTokenFromReadWriteToken({
      token,
      pathname: storageKey,
      allowedContentTypes: ["application/pdf"],
      maximumSizeInBytes: size,
      validUntil: now + UPLOAD_TOKEN_MS,
      addRandomSuffix: false,
      allowOverwrite: false,
    });
    return { kind: "blob", pathname: storageKey, clientToken };
  },

  async openRead(storageKey, range) {
    const result = await get(storageKey, {
      access: "private",
      useCache: false,
      headers: range ? { range } : undefined,
    });
    if (!result) return null;
    return {
      stream: result.stream,
      size: result.blob.size,
      contentType: result.blob.contentType,
      statusCode: result.statusCode,
      headers: new Headers(result.headers),
    };
  },

  readAll(storageKey, maxBytes) {
    return readAll(this.openRead.bind(this), storageKey, maxBytes);
  },

  async writeLocal() {
    throw new Error("Direct local uploads are unavailable for Blob storage");
  },

  async delete(storageKey) {
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (!token) throw new Error("Blob storage is not configured");
    try {
      await del(storageKey, { token });
    } catch (error) {
      if (!missingBlob(error)) throw error;
    }
  },
};

export function materialStorage(): MaterialStorageBackend {
  return materialBlobEnabled() ? blobStorage : localStorage;
}
