"use client";

import { FileText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { MAX_FILE_BYTES } from "@/lib/materials";
import { hasFiles, removeFile, saveFile, sha256Hex } from "@/lib/material-store";
import { loadMaterialPdf } from "@/lib/material-pdf";

type MaterialItem = {
  id: string;
  sha256: string;
  title: string;
  fileName: string;
  sizeBytes: number;
  pageCount: number;
  lastPage: number;
  updatedAt: Date | string;
};

type ErrorKey = "tooLarge" | "notPdf" | "encrypted" | "damaged" | "storageFull" | "mismatch" | "tooManyPages" | "tooMany" | "badRequest" | "error" | "deleteFailed";

function getErrorKey(code: unknown): ErrorKey {
  switch (code) {
    case "too_large": return "tooLarge";
    case "not_pdf": return "notPdf";
    case "encrypted": return "encrypted";
    case "damaged": return "damaged";
    case "storage_full": return "storageFull";
    case "mismatch": return "mismatch";
    case "too_many_pages": return "tooManyPages";
    case "too_many": return "tooMany";
    case "bad_request": return "badRequest";
    default: return "error";
  }
}

function isQuotaError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "name" in error && error.name === "QuotaExceededError");
}

function fileSize(sizeBytes: number): string {
  if (sizeBytes < 1024 * 1024) return `${Math.max(0.1, sizeBytes / 1024).toFixed(1)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MaterialsShelf({ items, userId }: { items: MaterialItem[]; userId: string }) {
  const t = useTranslations("materials");
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const repickTarget = useRef<MaterialItem | null>(null);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [localFiles, setLocalFiles] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [repickError, setRepickError] = useState<{ id: string; key: ErrorKey } | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void hasFiles(userId, items.map((item) => item.sha256))
      .then((found) => {
        if (active) setLocalFiles(found);
      })
      .catch(() => {
        if (active) setLocalFiles(new Set());
      });
    return () => {
      active = false;
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
    };
  }, [items, userId]);

  function openPicker(target: MaterialItem | null) {
    repickTarget.current = target;
    setError(null);
    setRepickError(null);
    if (inputRef.current) {
      inputRef.current.value = "";
      inputRef.current.click();
    }
  }

  async function processFile(file: File) {
    const target = repickTarget.current;
    let pendingMetadataHash: string | null = null;
    const fail = (key: ErrorKey) => {
      if (target) setRepickError({ id: target.id, key });
      else setError(key);
    };
    const discardRejectedFile = async (sha256: string) => {
      try {
        await removeFile(userId, sha256);
      } catch {}
      setLocalFiles((current) => {
        const next = new Set(current);
        next.delete(sha256);
        return next;
      });
    };
    setError(null);
    setRepickError(null);
    setBusy(true);
    try {
      if (file.size > MAX_FILE_BYTES) {
        fail("tooLarge");
        return;
      }
      const contentType = file.type.toLowerCase();
      if (!file.name.toLowerCase().endsWith(".pdf") || (contentType !== "" && contentType !== "application/pdf")) {
        fail("notPdf");
        return;
      }

      const sha256 = await sha256Hex(file);
      if (target && sha256 !== target.sha256) {
        fail("mismatch");
        return;
      }

      let pageCount: number | null = null;
      let loadingTask: Awaited<ReturnType<typeof loadMaterialPdf>>["loadingTask"] | null = null;
      try {
        const loaded = await loadMaterialPdf(new Uint8Array(await file.arrayBuffer()));
        loadingTask = loaded.loadingTask;
        const document = await loadingTask.promise;
        pageCount = document.numPages;
      } catch (pdfError) {
        fail(pdfError && typeof pdfError === "object" && "name" in pdfError && pdfError.name === "PasswordException" ? "encrypted" : "damaged");
        return;
      } finally {
        if (loadingTask) await loadingTask.destroy().catch(() => undefined);
      }
      if (!pageCount || pageCount > 5000) {
        fail("tooManyPages");
        return;
      }

      const wasLocal = localFiles.has(sha256);
      try {
        await saveFile(userId, sha256, file);
      } catch (storageError) {
        fail(isQuotaError(storageError) ? "storageFull" : "error");
        return;
      }
      setLocalFiles((current) => new Set(current).add(sha256));

      if (target) {
        router.push(`/materials/${target.id}`);
        return;
      }
      if (!wasLocal) pendingMetadataHash = sha256;

      const response = await fetch("/api/materials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sha256, fileName: file.name, sizeBytes: file.size, pageCount }),
        cache: "no-store",
      });
      const result = await response.json().catch(() => null) as { id?: string; error?: { code?: string } } | null;
      if (!response.ok || !result?.id) {
        const rejectedHash = pendingMetadataHash;
        pendingMetadataHash = null;
        if (rejectedHash) await discardRejectedFile(rejectedHash);
        fail(getErrorKey(result?.error?.code));
        return;
      }
      pendingMetadataHash = null;
      router.push(`/materials/${result.id}`);
    } catch {
      const rejectedHash = pendingMetadataHash;
      pendingMetadataHash = null;
      if (rejectedHash) await discardRejectedFile(rejectedHash);
      fail("error");
    } finally {
      setBusy(false);
      repickTarget.current = null;
    }
  }

  async function deleteMaterial(item: MaterialItem) {
    if (confirmingId !== item.id) {
      setConfirmingId(item.id);
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
      confirmTimer.current = setTimeout(() => setConfirmingId(null), 4_000);
      return;
    }
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
    setConfirmingId(null);
    const response = await fetch(`/api/materials/${item.id}`, { method: "DELETE", cache: "no-store" });
    if (!response.ok) {
      setError("deleteFailed");
      return;
    }
    try {
      await removeFile(userId, item.sha256);
    } catch {
      setError("deleteFailed");
    }
    router.refresh();
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        aria-label={t("fileInput")}
        className="sr-only"
        disabled={busy}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void processFile(file);
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">{t("title")}</h1>
        <button type="button" className="btn btn-primary min-h-11 whitespace-nowrap" disabled={busy} onClick={() => openPicker(null)}>
          <FileText size={18} aria-hidden />
          {t("add")}
        </button>
      </div>
      {busy ? <p className="text-sm text-muted" role="status">{t("opening")}</p> : null}
      {error ? <p className="text-sm font-semibold text-brand" role="alert">{t(error)}</p> : null}

      {items.length > 0 ? (
        <section className="flex flex-col gap-3" aria-label={t("title")}>
          {items.map((item) => {
            const hasLocalFile = localFiles.has(item.sha256);
            return (
              <article key={item.id} className="card flex min-w-0 flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <div className="min-w-0">
                  <h2 className="truncate font-bold" title={item.title}>{item.title}</h2>
                  <p className="mt-1 text-xs text-muted">
                    {t("pageCount", { count: item.pageCount })} · {fileSize(item.sizeBytes)} · {t("lastPage", { page: item.lastPage, count: item.pageCount })}
                  </p>
                  {repickError?.id === item.id ? <p className="mt-2 text-sm font-semibold text-brand" role="alert">{t(repickError.key)}</p> : null}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {hasLocalFile ? (
                    <Link className="btn btn-ghost min-h-11 min-w-11" href={`/materials/${item.id}`}>{t("read")}</Link>
                  ) : (
                    <button type="button" className="btn btn-ghost min-h-11 min-w-11" disabled={busy} onClick={() => openPicker(item)}>{t("chooseAgain")}</button>
                  )}
                  <button
                    type="button"
                    className={`btn min-h-11 min-w-11 ${confirmingId === item.id ? "btn-primary" : "btn-ghost text-brand"}`}
                    disabled={busy}
                    onClick={() => void deleteMaterial(item)}
                  >
                    {confirmingId === item.id ? t("confirmDelete") : t("delete")}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      ) : null}
    </div>
  );
}
