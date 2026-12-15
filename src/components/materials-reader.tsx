"use client";

import "pdfjs-dist/web/pdf_viewer.css";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Eraser,
  Highlighter,
  ListTree,
  Minus,
  Pen,
  PenLine,
  Plus,
  Redo2,
  Search,
  Undo2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useMaterialAnnotations, type AnnotationTool } from "@/components/material-annotations";
import { MAX_FILE_BYTES } from "@/lib/materials";
import { getFile, saveFile, sha256Hex } from "@/lib/material-store";
import { loadMaterialPdf } from "@/lib/material-pdf";

type Props = {
  id: string;
  sha256: string;
  title: string;
  fileName: string;
  pageCount: number;
  lastPage: number;
  userId: string;
};

type OutlineEntry = {
  title: string;
  dest: string | unknown[] | null;
  items?: OutlineEntry[];
};

type ErrorKey = "tooLarge" | "notPdf" | "encrypted" | "damaged" | "storageFull" | "mismatch" | "tooManyPages" | "badRequest" | "error";
type PdfLoadingTask = Awaited<ReturnType<typeof loadMaterialPdf>>["loadingTask"];
type PdfDocument = Awaited<PdfLoadingTask["promise"]>;
type PdfViewerModule = typeof import("pdfjs-dist/legacy/web/pdf_viewer.mjs");
type PdfViewerInstance = InstanceType<PdfViewerModule["PDFViewer"]>;
type PdfLinkServiceInstance = InstanceType<PdfViewerModule["PDFLinkService"]>;
type PdfFindControllerInstance = InstanceType<PdfViewerModule["PDFFindController"]>;
type PdfEventBus = {
  on: (name: string, listener: Function) => void;
  off: (name: string, listener: Function) => void;
};

const ANNOTATION_COLOR_LABELS = {
  "#111827": "colorBlack",
  "#dc2626": "colorRed",
  "#2563eb": "colorBlue",
  "#16a34a": "colorGreen",
  "#facc15": "colorYellow",
  "#4ade80": "colorLime",
  "#60a5fa": "colorLightBlue",
} as const;

function isQuotaError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "name" in error && error.name === "QuotaExceededError");
}

export function MaterialsReader({ id, sha256, title, fileName, pageCount, lastPage, userId }: Props) {
  const t = useTranslations("materials");
  const annotations = useMaterialAnnotations(id);
  const connectAnnotations = annotations.connect;
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerElementRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const viewerRef = useRef<{ currentPageNumber: number; currentScale: number; currentScaleValue: string } | null>(null);
  const linkServiceRef = useRef<{ goToDestination: (dest: string | unknown[]) => void } | null>(null);
  const eventBusRef = useRef<{ dispatch: (name: string, data: object) => void } | null>(null);
  const latestPage = useRef(lastPage);
  const lastProgressPage = useRef(lastPage);
  const hasLoadedDocument = useRef(false);
  const progressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [missing, setMissing] = useState(false);
  const [opening, setOpening] = useState(true);
  const [pickerBusy, setPickerBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [page, setPage] = useState(lastPage);
  const [pageInput, setPageInput] = useState(String(lastPage));
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const lastFindQuery = useRef<string | null>(null);
  const [searchFailed, setSearchFailed] = useState(false);
  const [outline, setOutline] = useState<OutlineEntry[]>([]);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const flushProgress = useCallback((value = latestPage.current) => {
    if (!Number.isInteger(value) || value < 1 || value > pageCount || lastProgressPage.current === value) return;
    const previousPage = lastProgressPage.current;
    lastProgressPage.current = value;
    void fetch(`/api/materials/${id}/progress`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ page: value }),
      keepalive: true,
      cache: "no-store",
    }).then((response) => {
      if (!response.ok && lastProgressPage.current === value) lastProgressPage.current = previousPage;
    }).catch(() => {
      if (lastProgressPage.current === value) lastProgressPage.current = previousPage;
    });
  }, [id, pageCount]);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: PdfLoadingTask | null = null;
    let pdfDocument: PdfDocument | null = null;
    let pdfViewer: PdfViewerInstance | null = null;
    let linkService: PdfLinkServiceInstance | null = null;
    let findController: PdfFindControllerInstance | null = null;
    let eventBus: PdfEventBus | null = null;
    let annotationLayerCleanup: (() => void) | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let resizeRestoreFrame: number | null = null;
    let resizeRestoreVersion = 0;
    let resizeRestoreInProgress = false;
    let pageChangingListener: ((event: Record<string, unknown>) => void) | null = null;
    let pagesInitListener: (() => void) | null = null;
    let pageRenderedListener: ((event: Record<string, unknown>) => void) | null = null;
    let findStateListener: ((event: Record<string, unknown>) => void) | null = null;
    let restoringInitialPage = true;
    let initialPageRenderFailed = false;
    let finishInitialRestore: (() => void) | null = null;
    hasLoadedDocument.current = false;
    setOpening(true);
    setMissing(false);
    setError(null);

    function resetPdfViewer() {
      try {
        pdfViewer?.cleanup();
      } catch {}
      try {
        pdfViewer?.setDocument(null as unknown as PdfDocument);
      } catch {}
      try {
        linkService?.setDocument(null);
      } catch {}
      try {
        findController?.setDocument(null as unknown as PdfDocument);
      } catch {}
    }

    function cancelResizeRestore() {
      resizeRestoreVersion += 1;
      resizeRestoreInProgress = false;
      if (resizeRestoreFrame !== null) {
        cancelAnimationFrame(resizeRestoreFrame);
        resizeRestoreFrame = null;
      }
    }

    async function openDocument() {
      const blob = await getFile(userId, sha256);
      if (cancelled) return;
      if (!blob) {
        setMissing(true);
        setOpening(false);
        return;
      }
      if (!containerRef.current || !viewerElementRef.current) return;

      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const viewerModule = await import("pdfjs-dist/legacy/web/pdf_viewer.mjs");
      if (cancelled) return;
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
      const bus = new viewerModule.EventBus();
      eventBus = bus;
      const documentLinkService = new viewerModule.PDFLinkService({
        eventBus: bus,
        externalLinkTarget: viewerModule.LinkTarget.BLANK,
        externalLinkRel: "noopener noreferrer nofollow",
      });
      linkService = documentLinkService;
      const documentFindController = new viewerModule.PDFFindController({ eventBus: bus, linkService: documentLinkService });
      findController = documentFindController;
      const initialPage = Math.max(1, Math.min(pageCount, lastPage || 1));
      const initialRestore = new Promise<void>((resolve) => {
        finishInitialRestore = resolve;
      });
      const documentViewer = new viewerModule.PDFViewer({
        container: containerRef.current,
        viewer: viewerElementRef.current,
        eventBus: bus,
        linkService: documentLinkService,
        findController: documentFindController,
        textLayerMode: 1,
        annotationMode: pdfjs.AnnotationMode.ENABLE,
        annotationEditorMode: pdfjs.AnnotationEditorType.DISABLE,
      });
      pdfViewer = documentViewer;
      documentLinkService.setViewer(documentViewer);
      viewerRef.current = documentViewer;
      linkServiceRef.current = documentLinkService;
      eventBusRef.current = bus;
      resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry || entry.contentRect.width <= 0 || entry.contentRect.height <= 0 || restoringInitialPage) return;
        const scaleValue = documentViewer.currentScaleValue;
        if (scaleValue !== "auto" && scaleValue !== "page-width") return;

        const pageNumber = latestPage.current;
        const viewerContainer = containerRef.current;
        const pageSelector = `.page[data-page-number="${pageNumber}"]`;
        const initialPageElement = viewerElementRef.current?.querySelector<HTMLElement>(pageSelector);
        const scrollFraction = viewerContainer && initialPageElement && initialPageElement.offsetHeight > 0
          ? Math.min(1, Math.max(0, (viewerContainer.scrollTop - initialPageElement.offsetTop) / initialPageElement.offsetHeight))
          : null;
        const version = ++resizeRestoreVersion;
        resizeRestoreInProgress = true;
        if (resizeRestoreFrame !== null) cancelAnimationFrame(resizeRestoreFrame);
        if (progressTimer.current) {
          clearTimeout(progressTimer.current);
          progressTimer.current = null;
        }
        if (pageNumber !== lastProgressPage.current) flushProgress(pageNumber);

        const restorePagePosition = () => {
          const container = containerRef.current;
          const pageElement = viewerElementRef.current?.querySelector<HTMLElement>(pageSelector);
          if (scrollFraction !== null && container && pageElement && pageElement.offsetHeight > 0) {
            container.scrollTop = pageElement.offsetTop + scrollFraction * pageElement.offsetHeight;
          } else {
            documentViewer.currentPageNumber = pageNumber;
          }
        };

        documentViewer.currentScaleValue = scaleValue;
        restorePagePosition();
        latestPage.current = pageNumber;
        setPage(pageNumber);
        setPageInput(String(pageNumber));

        const restorePage = (framesRemaining: number) => {
          if (cancelled || version !== resizeRestoreVersion) return;
          restorePagePosition();
          latestPage.current = pageNumber;
          setPage(pageNumber);
          setPageInput(String(pageNumber));
          if (framesRemaining > 0) {
            resizeRestoreFrame = requestAnimationFrame(() => restorePage(framesRemaining - 1));
          } else {
            resizeRestoreFrame = null;
            resizeRestoreInProgress = false;
          }
        };
        resizeRestoreFrame = requestAnimationFrame(() => restorePage(2));
      });
      resizeObserver.observe(containerRef.current);
      pageChangingListener = (event) => {
        const nextPage = Number(event.pageNumber);
        if (!Number.isInteger(nextPage)) return;
        if (resizeRestoreInProgress) return;
        latestPage.current = nextPage;
        setPage(nextPage);
        setPageInput(String(nextPage));
        if (restoringInitialPage) return;
        if (progressTimer.current) clearTimeout(progressTimer.current);
        progressTimer.current = setTimeout(() => flushProgress(nextPage), 800);
      };
      pagesInitListener = () => {
        documentViewer.currentScaleValue = "auto";
        documentViewer.currentPageNumber = initialPage;
      };
      pageRenderedListener = (event) => {
        if (Number(event.pageNumber) !== initialPage) return;
        if (event.error) {
          initialPageRenderFailed = true;
          setError("damaged");
          eventBus?.off("pagerendered", pageRenderedListener!);
          finishInitialRestore?.();
          finishInitialRestore = null;
          return;
        }
        const pageElement = viewerElementRef.current?.querySelector<HTMLElement>(
          `.page[data-page-number="${initialPage}"]`,
        );
        const viewerContainer = containerRef.current;
        if (pageElement && viewerContainer) {
          viewerContainer.scrollTop +=
            pageElement.getBoundingClientRect().top -
            viewerContainer.getBoundingClientRect().top;
        }
        documentViewer.currentPageNumber = initialPage;
        latestPage.current = initialPage;
        setPage(initialPage);
        setPageInput(String(initialPage));
        restoringInitialPage = false;
        eventBus?.off("pagerendered", pageRenderedListener!);
        finishInitialRestore?.();
        finishInitialRestore = null;
      };
      findStateListener = (event) => setSearchFailed(Number(event.state) === viewerModule.FindState.NOT_FOUND);
      eventBus.on("pagechanging", pageChangingListener);
      eventBus.on("pagesinit", pagesInitListener as (event: Record<string, unknown>) => void);
      eventBus.on("pagerendered", pageRenderedListener);
      eventBus.on("updatefindcontrolstate", findStateListener);

      const loaded = await loadMaterialPdf(new Uint8Array(await blob.arrayBuffer()));
      loadingTask = loaded.loadingTask;
      pdfDocument = await loadingTask.promise;
      if (cancelled) {
        await pdfDocument.destroy();
        await loadingTask.destroy();
        return;
      }
      await pdfDocument.getPage(initialPage);
      const annotationViewerRoot = viewerElementRef.current;
      if (!annotationViewerRoot) throw new Error("PDF viewer is unavailable");
      annotationLayerCleanup = connectAnnotations(
        annotationViewerRoot,
        bus as unknown as Parameters<typeof connectAnnotations>[1],
        (index) => documentViewer.getPageView(index),
      );
      hasLoadedDocument.current = true;
      documentViewer.setDocument(pdfDocument);
      documentLinkService.setDocument(pdfDocument);
      documentFindController.setDocument(pdfDocument);
      const [outlineEntries] = await Promise.all([
        pdfDocument.getOutline() as Promise<OutlineEntry[] | null>,
        initialRestore,
      ]);
      if (initialPageRenderFailed) throw new Error("Initial PDF page failed to render");
      if (cancelled) return;
      setOutline(outlineEntries ?? []);
      setOpening(false);
    }

    void openDocument().catch(async (openError: unknown) => {
      if (cancelled) return;
      annotationLayerCleanup?.();
      resetPdfViewer();
      if (pdfDocument) await pdfDocument.destroy().catch(() => undefined);
      if (loadingTask) await loadingTask.destroy().catch(() => undefined);
      if (eventBus && pageChangingListener) eventBus.off("pagechanging", pageChangingListener);
      if (eventBus && pagesInitListener) eventBus.off("pagesinit", pagesInitListener);
      if (eventBus && pageRenderedListener) eventBus.off("pagerendered", pageRenderedListener);
      if (eventBus && findStateListener) eventBus.off("updatefindcontrolstate", findStateListener);
      finishInitialRestore?.();
      cancelResizeRestore();
      resizeObserver?.disconnect();
      viewerRef.current = null;
      linkServiceRef.current = null;
      eventBusRef.current = null;
      pdfViewer = null;
      linkService = null;
      findController = null;
      setError(openError && typeof openError === "object" && "name" in openError && openError.name === "PasswordException" ? "encrypted" : "damaged");
      setOpening(false);
    });

    const onPageHide = () => {
      if (hasLoadedDocument.current) flushProgress();
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      cancelled = true;
      window.removeEventListener("pagehide", onPageHide);
      if (progressTimer.current) {
        clearTimeout(progressTimer.current);
        progressTimer.current = null;
      }
      if (hasLoadedDocument.current) flushProgress();
      if (eventBus && pageChangingListener) eventBus.off("pagechanging", pageChangingListener);
      if (eventBus && pagesInitListener) eventBus.off("pagesinit", pagesInitListener as (event: Record<string, unknown>) => void);
      if (eventBus && pageRenderedListener) eventBus.off("pagerendered", pageRenderedListener);
      if (eventBus && findStateListener) eventBus.off("updatefindcontrolstate", findStateListener);
      finishInitialRestore?.();
      cancelResizeRestore();
      resizeObserver?.disconnect();
      resetPdfViewer();
      viewerRef.current = null;
      linkServiceRef.current = null;
      eventBusRef.current = null;
      if (pdfDocument) void pdfDocument.destroy();
      if (loadingTask) void loadingTask.destroy();
      pdfViewer = null;
      linkService = null;
      findController = null;
    };
  }, [connectAnnotations, flushProgress, id, lastPage, pageCount, reloadKey, sha256, userId]);

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setPickerBusy(true);
    try {
      if (file.size > MAX_FILE_BYTES) {
        setError("tooLarge");
        return;
      }
      const contentType = file.type.toLowerCase();
      if (!file.name.toLowerCase().endsWith(".pdf") || (contentType !== "" && contentType !== "application/pdf")) {
        setError("notPdf");
        return;
      }
      if (await sha256Hex(file) !== sha256) {
        setError("mismatch");
        return;
      }
      try {
        await saveFile(userId, sha256, file);
      } catch (storageError) {
        setError(isQuotaError(storageError) ? "storageFull" : "error");
        return;
      }
      setMissing(false);
      setReloadKey((key) => key + 1);
    } catch {
      setError("error");
    } finally {
      setPickerBusy(false);
    }
  }

  function openPicker() {
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  }

  function changePage(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    const next = Number(pageInput);
    if (Number.isInteger(next) && next >= 1 && next <= pageCount && viewerRef.current) {
      viewerRef.current.currentPageNumber = next;
    } else {
      setPageInput(String(page));
    }
  }

  function search(event: KeyboardEvent<HTMLInputElement>) {
    const query = searchQuery.trim();
    if (event.key !== "Enter" || !query) return;
    setSearchFailed(false);
    event.preventDefault();
    const type = lastFindQuery.current === query ? "again" : "";
    lastFindQuery.current = query;
    eventBusRef.current?.dispatch("find", {
      source: event.currentTarget,
      type,
      query,
      phraseSearch: true,
      caseSensitive: false,
      entireWord: false,
      highlightAll: true,
      findPrevious: event.shiftKey,
    });
  }

  function renderOutline(entries: OutlineEntry[], depth = 0) {
    return entries.map((entry, index) => (
      <li key={`${depth}:${index}:${entry.title}`}>
        {entry.dest ? (
          <button
            type="button"
            className="min-h-11 w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-paper"
            style={{ paddingInlineStart: `${12 + depth * 12}px` }}
            onClick={() => {
              if (entry.dest) linkServiceRef.current?.goToDestination(entry.dest);
              setOutlineOpen(false);
            }}
          >
            {entry.title}
          </button>
        ) : <span className="block px-3 py-2 text-sm font-semibold" style={{ paddingInlineStart: `${12 + depth * 12}px` }}>{entry.title}</span>}
        {entry.items?.length ? <ul>{renderOutline(entry.items, depth + 1)}</ul> : null}
      </li>
    ));
  }

  if (missing || error) {
    return (
      <div className="fixed inset-0 z-40 flex items-start justify-center overflow-auto bg-[#e9ebee] p-4 pt-10" data-material-reader>
        <section className="card w-full max-w-md p-4 sm:p-5">
          <Link href="/materials" aria-label={t("back")} className="btn btn-ghost min-h-11 w-fit gap-2 px-3">
            <ArrowLeft size={18} aria-hidden />
            {t("back")}
          </Link>
          <h1 className="mt-3 truncate font-bold" title={fileName}>{fileName}</h1>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            aria-label={t("fileInput")}
            className="sr-only"
            disabled={pickerBusy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              void chooseFile(file);
            }}
          />
          <button type="button" className="btn btn-primary mt-3 min-h-11" disabled={pickerBusy} onClick={openPicker}>
            {t("chooseAgain")}
          </button>
          {error ? <p className="mt-3 text-sm font-semibold text-brand" role="alert">{t(error)}</p> : null}
          {pickerBusy ? <p className="mt-3 text-sm text-muted" role="status">{t("opening")}</p> : null}
        </section>
      </div>
    );
  }

  return (
    <>
    <div className="fixed inset-0 z-40 flex min-w-0 flex-col overflow-hidden bg-[#e9ebee]" data-material-reader style={{ visibility: opening ? "hidden" : "visible" }}>
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        aria-label={t("fileInput")}
        className="sr-only"
        disabled={pickerBusy}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          void chooseFile(file);
        }}
      />
      <div className="flex min-h-14 shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-white px-2 sm:gap-2 sm:px-3">
        <Link href="/materials" aria-label={t("back")} className="btn btn-ghost min-h-11 min-w-11 shrink-0 px-2">
          <ArrowLeft size={18} aria-hidden />
          <span className="sr-only">{t("back")}</span>
        </Link>
        <span className="hidden max-w-56 truncate text-sm font-semibold sm:block" title={title}>{title}</span>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" aria-label={t("previous")} className="btn btn-ghost min-h-11 min-w-11 px-2" disabled={page <= 1} onClick={() => { if (viewerRef.current) viewerRef.current.currentPageNumber = Math.max(1, page - 1); }}>
            <ChevronLeft size={18} aria-hidden />
          </button>
          <button type="button" aria-label={t("next")} className="btn btn-ghost min-h-11 min-w-11 px-2" disabled={page >= pageCount} onClick={() => { if (viewerRef.current) viewerRef.current.currentPageNumber = Math.min(pageCount, page + 1); }}>
            <ChevronRight size={18} aria-hidden />
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-1 text-sm">
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label={t("pageInput")}
            className="input min-h-11 !w-16 px-2 text-center"
            value={pageInput}
            onChange={(event) => setPageInput(event.currentTarget.value)}
            onKeyDown={changePage}
          />
          <span className="whitespace-nowrap text-muted">/ {pageCount}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" aria-label={t("zoomOut")} className="btn btn-ghost min-h-11 min-w-11 px-2" onClick={() => { if (viewerRef.current) viewerRef.current.currentScale = Math.max(0.25, viewerRef.current.currentScale - 0.1); }}>
            <Minus size={18} aria-hidden />
          </button>
          <button type="button" aria-label={t("zoomIn")} className="btn btn-ghost min-h-11 min-w-11 px-2" onClick={() => { if (viewerRef.current) viewerRef.current.currentScale += 0.1; }}>
            <Plus size={18} aria-hidden />
          </button>
          <button type="button" aria-label={t("fitWidth")} className="btn btn-ghost min-h-11 whitespace-nowrap px-3 text-xs" onClick={() => { if (viewerRef.current) viewerRef.current.currentScaleValue = "page-width"; }}>
            {t("fitWidth")}
          </button>
        </div>
        <button
          type="button"
          aria-label={t("toggleSearch")}
          aria-expanded={searchOpen}
          className="btn btn-ghost min-h-11 min-w-11 shrink-0 px-2 sm:hidden"
          onClick={() => setSearchOpen((open) => !open)}
        >
          {searchOpen ? <X size={18} aria-hidden /> : <Search size={18} aria-hidden />}
        </button>
        <div className={`${searchOpen ? "flex" : "hidden"} shrink-0 items-center gap-2 sm:flex`}>
          <input
            type="search"
            aria-label={t("search")}
            placeholder={t("search")}
            className="input min-h-11 w-40 text-sm sm:w-48"
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.currentTarget.value);
              lastFindQuery.current = null;
            }}
            onKeyDown={search}
          />
          {searchFailed ? <span className="text-xs font-semibold text-muted">{t("notFound")}</span> : null}
        </div>
        <button
          type="button"
          aria-label={t("penToggle")}
          aria-pressed={annotations.active}
          data-annotation-control
          className={`btn ${annotations.active ? "btn-primary" : "btn-ghost"} min-h-11 shrink-0 gap-2 px-3`}
          disabled={!annotations.available}
          onClick={() => annotations.setActive(!annotations.active)}
        >
          <PenLine size={18} aria-hidden />
          {t("penToggle")}
        </button>
        {annotations.active ? (
          <div className="flex shrink-0 items-center gap-1">
            {([
              ["pen", Pen, "penTool"],
              ["highlighter", Highlighter, "highlighterTool"],
              ["eraser", Eraser, "eraserTool"],
            ] as const).map(([annotationTool, Icon, label]) => (
              <button
                key={annotationTool}
                type="button"
                aria-label={t(label)}
                aria-pressed={annotations.tool === annotationTool}
                data-annotation-control
                data-annotation-tool={annotationTool}
                className={`btn ${annotations.tool === annotationTool ? "btn-primary" : "btn-ghost"} min-h-11 min-w-11 shrink-0 px-2`}
                onClick={() => annotations.setTool(annotationTool as AnnotationTool)}
              >
                <Icon size={18} aria-hidden />
              </button>
            ))}
            {annotations.colors.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={t(ANNOTATION_COLOR_LABELS[swatch as keyof typeof ANNOTATION_COLOR_LABELS])}
                aria-pressed={annotations.color === swatch}
                data-annotation-control
                data-annotation-color={swatch}
                className={`btn btn-ghost min-h-11 min-w-11 shrink-0 p-2 ${annotations.color === swatch ? "ring-2 ring-brand ring-offset-1" : ""}`}
                onClick={() => annotations.setColor(swatch)}
              >
                <span className="size-5 rounded-full border border-black/20" style={{ backgroundColor: swatch }} />
              </button>
            ))}
            <button
              type="button"
              aria-label={t("undo")}
              data-annotation-control
              className="btn btn-ghost min-h-11 min-w-11 shrink-0 px-2"
              disabled={!annotations.canUndo}
              onClick={annotations.undo}
            >
              <Undo2 size={18} aria-hidden />
            </button>
            <button
              type="button"
              aria-label={t("redo")}
              data-annotation-control
              className="btn btn-ghost min-h-11 min-w-11 shrink-0 px-2"
              disabled={!annotations.canRedo}
              onClick={annotations.redo}
            >
              <Redo2 size={18} aria-hidden />
            </button>
          </div>
        ) : null}
        {annotations.hasPending ? (
          <span className="flex min-h-11 shrink-0 items-center px-2" role="img" aria-label={t("annotationSyncing")}>
            <CloudOff size={18} aria-hidden />
          </span>
        ) : null}
        {annotations.error ? (
          <span className="max-w-48 shrink-0 text-xs font-semibold text-muted" role="alert">{t(annotations.error)}</span>
        ) : null}
        {outline.length ? (
          <button type="button" aria-label={t("outline")} aria-expanded={outlineOpen} className="btn btn-ghost min-h-11 min-w-11 shrink-0 px-2" onClick={() => setOutlineOpen((open) => !open)}>
            <ListTree size={18} aria-hidden />
          </button>
        ) : null}
      </div>
      <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <div ref={containerRef} className="pdfViewerContainer absolute inset-0 min-w-0 overflow-auto">
          <div ref={viewerElementRef} className="pdfViewer" />
        </div>
        {outlineOpen && outline.length ? (
          <>
            <button type="button" className="absolute inset-0 z-10 bg-black/20 sm:hidden" aria-label={t("outline")} onClick={() => setOutlineOpen(false)} />
            <aside className="absolute inset-x-0 bottom-0 z-20 max-h-[70%] overflow-auto rounded-t-2xl border border-line bg-white p-3 shadow-xl sm:relative sm:inset-auto sm:max-h-none sm:w-80 sm:shrink-0 sm:rounded-none sm:border-y-0 sm:border-r-0 sm:p-4 sm:shadow-none">
              <ul className="space-y-1">{renderOutline(outline)}</ul>
            </aside>
          </>
        ) : null}
      </div>
    </div>
    {opening ? (
      <div className="fixed inset-0 z-50 flex items-start justify-center bg-[#e9ebee] p-4 pt-10">
        <section className="card w-full max-w-md p-4 sm:p-5">
          <Link href="/materials" aria-label={t("back")} className="btn btn-ghost min-h-11 w-fit gap-2 px-3">
            <ArrowLeft size={18} aria-hidden />
            {t("back")}
          </Link>
          <h1 className="mt-3 truncate font-bold" title={fileName}>{fileName}</h1>
          <p className="mt-3 text-sm text-muted" role="status">{t("opening")}</p>
        </section>
      </div>
    ) : null}
    </>
  );
}
