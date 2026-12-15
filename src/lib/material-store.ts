"use client";

type StoredFile = {
  blob: Blob;
  fileName: string;
  savedAt: number;
};

const DATABASE_NAME = "chinish-materials";
const STORE_NAME = "files";
const DATABASE_VERSION = 1;

let databasePromise: Promise<IDBDatabase> | null = null;
let persistenceRequested = false;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB is unavailable"));
  if (databasePromise) return databasePromise;

  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        databasePromise = null;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not open local PDF storage"));
    request.onblocked = () => reject(new Error("Local PDF storage upgrade is blocked"));
  }).catch((error: unknown) => {
    databasePromise = null;
    throw error;
  });
  databasePromise = opening;
  return opening;
}

async function withStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore, setResult: (value: T) => void) => void,
): Promise<T> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    let result: T;
    let hasResult = false;
    const setResult = (value: T) => {
      result = value;
      hasResult = true;
    };
    transaction.oncomplete = () => {
      if (hasResult) resolve(result);
      else resolve(undefined as T);
    };
    transaction.onerror = () => reject(transaction.error ?? new Error("Local PDF storage request failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Local PDF storage request was aborted"));
    try {
      operation(transaction.objectStore(STORE_NAME), setResult);
    } catch (error) {
      transaction.abort();
      reject(error);
    }
  });
}

function fileKey(userId: string, sha256: string): string {
  return `${userId}:${sha256}`;
}

function requestPersistentStorageOnce(): void {
  if (persistenceRequested || typeof navigator === "undefined") return;
  persistenceRequested = true;
  try {
    void navigator.storage?.persist?.().catch(() => undefined);
  } catch {}
}

export async function saveFile(userId: string, sha256: string, file: File): Promise<void> {
  await withStore<IDBValidKey>("readwrite", (store, setResult) => {
    const request = store.put({ blob: file, fileName: file.name, savedAt: Date.now() } satisfies StoredFile, fileKey(userId, sha256));
    request.onsuccess = () => setResult(request.result);
  });
  requestPersistentStorageOnce();
}

export async function getFile(userId: string, sha256: string): Promise<Blob | null> {
  return withStore<Blob | null>("readonly", (store, setResult) => {
    const request = store.get(fileKey(userId, sha256));
    request.onsuccess = () => {
      const record = request.result as StoredFile | undefined;
      setResult(record?.blob ?? null);
    };
  });
}

export async function removeFile(userId: string, sha256: string): Promise<void> {
  await withStore<void>("readwrite", (store, setResult) => {
    const request = store.delete(fileKey(userId, sha256));
    request.onsuccess = () => setResult(undefined);
  });
}

export async function hasFiles(userId: string, sha256s: string[]): Promise<Set<string>> {
  return withStore<Set<string>>("readonly", (store, setResult) => {
    const found = new Set<string>();
    if (!sha256s.length) {
      setResult(found);
      return;
    }
    let remaining = sha256s.length;
    for (const sha256 of sha256s) {
      const request = store.get(fileKey(userId, sha256));
      request.onsuccess = () => {
        if (request.result) found.add(sha256);
        remaining -= 1;
        if (remaining === 0) setResult(found);
      };
    }
  });
}

export async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
