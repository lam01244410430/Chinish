"use client";

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
type PdfViewer = typeof import("pdfjs-dist/legacy/web/pdf_viewer.mjs");

const PDF_JS_URL = "/pdfjs/pdf.min.mjs";
const PDF_VIEWER_URL = "/pdfjs/pdf_viewer.mjs";

export function importPdfJs(): Promise<PdfJs> {
  return import(/* webpackIgnore: true */ PDF_JS_URL) as Promise<PdfJs>;
}

export async function importPdfViewer(): Promise<PdfViewer> {
  await importPdfJs();
  return import(/* webpackIgnore: true */ PDF_VIEWER_URL) as Promise<PdfViewer>;
}

export async function loadMaterialPdf(data: Uint8Array) {
  const pdfjs = await importPdfJs();
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const loadingTask = pdfjs.getDocument({
    data,
    cMapUrl: "/pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
    isEvalSupported: false,
    enableXfa: false,
  });
  return { pdfjs, loadingTask };
}
