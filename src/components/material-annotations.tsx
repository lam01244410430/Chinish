"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  HIGHLIGHT_COLORS,
  MAX_OPS_PER_REQUEST,
  PEN_COLORS,
  STROKE_ID_PATTERN,
  eraserSegmentFromPoint,
  strokeHitBySegment,
  type Stroke,
  type StrokeTool,
} from "@/lib/material-annotations";

export type AnnotationTool = StrokeTool | "eraser";
export type AnnotationError = "annotationTooLarge" | "tooManyStrokes" | "annotationInvalid" | "annotationError";
export type AnnotationHistoryEntry = {
  page: number;
  added: Stroke[];
  removed: Stroke[];
};

type PageQueue = {
  adds: Map<string, Stroke>;
  removes: Set<string>;
};

type OpsBatch = {
  add: Stroke[];
  remove: string[];
};

type AnnotationEventBus = {
  on: (name: string, listener: (event: Record<string, unknown>) => void) => void;
  off: (name: string, listener: (event: Record<string, unknown>) => void) => void;
};

type PageViewport = {
  width: number;
  height: number;
};

type PageView = {
  div?: HTMLElement;
  pdfPage?: { getViewport: (options: { scale: number }) => PageViewport };
};
type GetPageView = (index: number) => PageView | undefined;

type InkPresenter = {
  updateInkTrailStartPoint(event: PointerEvent, style: { color: string; diameter: number }): void;
};

type InkNavigator = Navigator & {
  ink?: {
    requestPresenter?: (options?: { presentationArea?: Element | null }) => Promise<InkPresenter>;
  };
};

type PointerSession = {
  page: number;
  layer: SVGSVGElement;
  pointerId: number;
  tool: AnnotationTool;
  inkPresenter?: InkPresenter | null;
  lastPoint?: [number, number];
  stroke?: Stroke;
  points?: number[];
  removed: Map<string, Stroke>;
};

type CommitAction = (page: number, added: Stroke[], removed: Stroke[]) => void;

const RETRY_DELAYS = [2000, 5000, 15000, 30000] as const;
const KEEPALIVE_BODY_LIMIT = 60000;
const SVG_NS = "http://www.w3.org/2000/svg";

function sameStroke(left: Stroke | undefined, right: Stroke | undefined): boolean {
  return left === right || (left !== undefined && right !== undefined && JSON.stringify(left) === JSON.stringify(right));
}

function applyOps(strokes: Stroke[], operations: OpsBatch): Stroke[] {
  const removed = new Set(operations.remove);
  const next = strokes.filter((stroke) => !removed.has(stroke.id));
  for (const stroke of operations.add) {
    const index = next.findIndex((item) => item.id === stroke.id);
    if (index === -1) next.push(stroke);
    else next[index] = stroke;
  }
  return next;
}

export function useMaterialAnnotations(materialId: string) {
  const [available, setAvailable] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [active, setActiveState] = useState(false);
  const [tool, setToolState] = useState<AnnotationTool>("pen");
  const [color, setColorState] = useState<string>(PEN_COLORS[0]);
  const [error, setError] = useState<AnnotationError | null>(null);
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false });
  const [hasPendingState, setHasPendingState] = useState(false);

  const viewerRootRef = useRef<HTMLElement | null>(null);
  const eventBusCleanupRef = useRef<(() => void) | null>(null);
  const loadedRef = useRef(false);
  const disposedRef = useRef(false);
  const activeRef = useRef(false);
  const availableRef = useRef(false);
  const loadFailedRef = useRef(false);
  const presenterByLayerRef = useRef(new WeakMap<SVGSVGElement, Promise<InkPresenter | null>>());
  const toolRef = useRef<AnnotationTool>("pen");
  const colorRef = useRef<string>(PEN_COLORS[0]);
  const penSeenRef = useRef(false);
  const pointerSessionRef = useRef<PointerSession | null>(null);
  const boundLayersRef = useRef(new WeakSet<SVGSVGElement>());
  const strokesRef = useRef(new Map<number, Stroke[]>());
  const acknowledgedRef = useRef(new Map<number, Stroke[]>());
  const projectedRef = useRef(new Map<number, Stroke[]>());
  const pendingRef = useRef(new Map<number, PageQueue>());
  const retryBatchesRef = useRef(new Map<number, OpsBatch>());
  const inFlightRef = useRef(new Set<number>());
  const inFlightTasksRef = useRef(new Map<number, Promise<void>>());
  const debounceTimersRef = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const retryTimersRef = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const retryCountRef = useRef(new Map<number, number>());
  const undoRef = useRef<AnnotationHistoryEntry[]>([]);
  const redoRef = useRef<AnnotationHistoryEntry[]>([]);
  const commitActionRef = useRef<CommitAction>(() => undefined);
  const flushPendingRef = useRef<() => void>(() => undefined);

  const getInkPresenter = useCallback((layer: SVGSVGElement) => {
    const existingPresenter = presenterByLayerRef.current.get(layer);
    if (existingPresenter) return existingPresenter;
    let presenter: Promise<InkPresenter | null>;
    try {
      const ink = (navigator as InkNavigator).ink;
      presenter = ink?.requestPresenter
        ? ink.requestPresenter({ presentationArea: layer }).catch(() => null)
        : Promise.resolve(null);
    } catch {
      presenter = Promise.resolve(null);
    }
    presenterByLayerRef.current.set(layer, presenter);
    return presenter;
  }, []);

  const refresh = useCallback(() => {
    if (disposedRef.current) return;
    setHistoryState({ canUndo: undoRef.current.length > 0, canRedo: redoRef.current.length > 0 });
    setHasPendingState(retryBatchesRef.current.size > 0 || loadFailedRef.current);
  }, []);

  const pageLayer = useCallback((page: number) => {
    return viewerRootRef.current?.querySelector<SVGSVGElement>(
      `svg[data-annotation-layer][data-page-number="${page}"]`,
    ) ?? null;
  }, []);

  const renderLayer = useCallback((page: number, layer = pageLayer(page)) => {
    if (!layer) return;
    const width = Number(layer.dataset.viewWidth) || 1;
    const height = Number(layer.dataset.viewHeight) || 1;
    const strokes = strokesRef.current.get(page) ?? [];
    const draft = pointerSessionRef.current?.page === page && pointerSessionRef.current.tool !== "eraser"
      ? pointerSessionRef.current.stroke
      : undefined;
    layer.replaceChildren();
    for (const stroke of draft ? [...strokes, draft] : strokes) {
      const path = document.createElementNS(SVG_NS, "path");
      const coordinates = stroke.points;
      let data = "";
      for (let index = 0; index + 1 < coordinates.length; index += 2) {
        data += `${index === 0 ? "M" : " L"} ${coordinates[index]! * width} ${coordinates[index + 1]! * height}`;
      }
      path.setAttribute("d", data);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", stroke.color);
      path.setAttribute("stroke-width", String(stroke.width * width));
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("pointer-events", "none");
      if (stroke.tool === "highlighter") {
        path.setAttribute("opacity", "0.35");
        path.style.mixBlendMode = "multiply";
      }
      layer.append(path);
    }
    layer.style.pointerEvents = activeRef.current && availableRef.current ? "auto" : "none";
    layer.style.touchAction = activeRef.current ? "none" : "auto";
  }, [pageLayer]);

  const renderAllLayers = useCallback(() => {
    const root = viewerRootRef.current;
    if (!root) return;
    root.querySelectorAll<HTMLElement>(".page[data-page-number]").forEach((pageElement) => {
      const page = Number(pageElement.dataset.pageNumber);
      if (Number.isInteger(page)) renderLayer(page);
    });
  }, [renderLayer]);

  const ensureLayer = useCallback((pageNumber: number, pageView?: PageView, existingElement?: HTMLElement) => {
    const pageElement = pageView?.div
      ?? existingElement
      ?? viewerRootRef.current?.querySelector<HTMLElement>(`.page[data-page-number="${pageNumber}"]`);
    if (!pageElement) return;
    pageElement.dataset.pageNumber = String(pageNumber);
    if (getComputedStyle(pageElement).position === "static") pageElement.style.position = "relative";

    const layers = [...pageElement.querySelectorAll<SVGSVGElement>("svg[data-annotation-layer]")];
    const layer = layers[0] ?? document.createElementNS(SVG_NS, "svg");
    for (const duplicate of layers.slice(1)) duplicate.remove();
    if (!layer.isConnected) pageElement.append(layer);

    const viewport = pageView?.pdfPage?.getViewport({ scale: 1 });
    const width = viewport?.width || pageElement.clientWidth || 1;
    const height = viewport?.height || pageElement.clientHeight || 1;
    layer.setAttribute("data-annotation-layer", "");
    layer.setAttribute("data-page-number", String(pageNumber));
    layer.setAttribute("viewBox", `0 0 ${width} ${height}`);
    layer.setAttribute("preserveAspectRatio", "none");
    layer.dataset.viewWidth = String(width);
    layer.dataset.viewHeight = String(height);
    layer.setAttribute("aria-hidden", "true");
    Object.assign(layer.style, {
      position: "absolute",
      inset: "0",
      width: "100%",
      height: "100%",
      overflow: "hidden",
      zIndex: "5",
      pointerEvents: activeRef.current && availableRef.current ? "auto" : "none",
      touchAction: activeRef.current ? "none" : "auto",
    });

    if (!boundLayersRef.current.has(layer)) {
      const normalize = (event: PointerEvent): [number, number] | null => {
        const rect = layer.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
        const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
        return [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000];
      };
      const normalizeUnclamped = (event: PointerEvent): [number, number] | null => {
        const rect = layer.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        return [(event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height];
      };
      const appendPoint = (session: PointerSession, event: PointerEvent) => {
        const point = normalize(event);
        if (!point || !session.points || session.points.length >= 4000) return;
        const previousIndex = session.points.length - 2;
        if (previousIndex >= 0) {
          const distance = Math.hypot(
            point[0] - session.points[previousIndex]!,
            point[1] - session.points[previousIndex + 1]!,
          );
          if (distance < 0.0015) return;
        }
        session.points.push(...point);
        if (session.stroke) session.stroke.points = [...session.points];
      };
      const processEraserPoint = (session: PointerSession, event: PointerEvent) => {
        const point = normalizeUnclamped(event);
        if (!point) {
          session.lastPoint = undefined;
          return;
        }
        const motion = eraserSegmentFromPoint(session.lastPoint, point);
        session.lastPoint = motion.lastPoint;
        if (!motion.segment) return;
        const current = strokesRef.current.get(session.page) ?? [];
        const hits = current.filter((stroke) => !session.removed.has(stroke.id)
          && strokeHitBySegment(stroke, ...motion.segment!));
        if (!hits.length) return;
        for (const stroke of hits) session.removed.set(stroke.id, stroke);
        strokesRef.current.set(session.page, current.filter((stroke) => !session.removed.has(stroke.id)));
        renderLayer(session.page);
        refresh();
      };
      const pointerSamples = (event: PointerEvent): PointerEvent[] => {
        const samples = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [];
        return samples.length ? samples : [event];
      };
      const onPointerDown = (event: PointerEvent) => {
        if (event.pointerType === "pen") penSeenRef.current = true;
        if (event.pointerType === "touch" && penSeenRef.current) return;
        if (!availableRef.current || !activeRef.current || event.button !== 0 || pointerSessionRef.current) return;
        const page = Number(layer.dataset.pageNumber);
        if (!Number.isInteger(page)) return;
        event.preventDefault();
        const activeTool = toolRef.current;
        const session: PointerSession = {
          page,
          layer,
          pointerId: event.pointerId,
          tool: activeTool,
          points: [],
          removed: new Map(),
        };
        if (activeTool !== "eraser") {
          const point = normalize(event);
          if (!point) return;
          const id = crypto.randomUUID().replaceAll("-", "").slice(0, 32);
          if (!STROKE_ID_PATTERN.test(id)) return;
          session.points = [...point];
          session.stroke = {
            id,
            tool: activeTool,
            color: colorRef.current,
            width: activeTool === "pen" ? 0.003 : 0.012,
            points: [...point],
          };
        }
        pointerSessionRef.current = session;
        if (activeTool === "pen") {
          void getInkPresenter(layer).then((presenter) => {
            if (pointerSessionRef.current === session) session.inkPresenter = presenter;
          });
        }
        try {
          layer.setPointerCapture(event.pointerId);
        } catch {}
        if (activeTool === "eraser") processEraserPoint(session, event);
        else renderLayer(page);
      };
      const onPointerMove = (event: PointerEvent) => {
        const session = pointerSessionRef.current;
        if (!session || session.layer !== layer || session.pointerId !== event.pointerId) return;
        event.preventDefault();
        for (const sample of pointerSamples(event)) {
          if (session.tool === "eraser") processEraserPoint(session, sample);
          else appendPoint(session, sample);
        }
        if (session.tool !== "eraser") {
          renderLayer(session.page);
          if (session.tool === "pen" && session.inkPresenter && session.stroke) {
            try {
              session.inkPresenter.updateInkTrailStartPoint(event, {
                color: session.stroke.color,
                diameter: Math.max(1, session.stroke.width * layer.getBoundingClientRect().width),
              });
            } catch {}
          }
        }
      };
      const finishPointer = (event: PointerEvent) => {
        const session = pointerSessionRef.current;
        if (!session || session.layer !== layer || session.pointerId !== event.pointerId) return;
        if (session.tool !== "eraser") {
          for (const sample of pointerSamples(event)) appendPoint(session, sample);
        } else {
          processEraserPoint(session, event);
        }
        pointerSessionRef.current = null;
        try {
          if (layer.hasPointerCapture(event.pointerId)) layer.releasePointerCapture(event.pointerId);
        } catch {}
        if (session.tool === "eraser") {
          const removed = [...session.removed.values()];
          if (removed.length) commitActionRef.current(session.page, [], removed);
        } else if (session.stroke && session.points?.length) {
          if (session.points.length === 2) session.stroke.points = [...session.points, ...session.points];
          else session.stroke.points = [...session.points];
          commitActionRef.current(session.page, [session.stroke], []);
        }
        renderLayer(session.page);
      };
      layer.addEventListener("pointerdown", onPointerDown);
      layer.addEventListener("pointermove", onPointerMove);
      layer.addEventListener("pointerup", finishPointer);
      layer.addEventListener("pointercancel", finishPointer);
      boundLayersRef.current.add(layer);
    }
    renderLayer(pageNumber, layer);
  }, [getInkPresenter, renderLayer, refresh]);

  function enqueueDiff(page: number, affectedIds: Set<string>) {
    const projected = projectedRef.current.get(page) ?? acknowledgedRef.current.get(page) ?? [];
    const desired = strokesRef.current.get(page) ?? [];
    let queue = pendingRef.current.get(page);
    for (const id of affectedIds) {
      const before = projected.find((stroke) => stroke.id === id);
      const after = desired.find((stroke) => stroke.id === id);
      if (sameStroke(before, after)) {
        queue?.adds.delete(id);
        queue?.removes.delete(id);
        continue;
      }
      queue ??= { adds: new Map(), removes: new Set() };
      if (after) {
        queue.adds.set(id, after);
        queue.removes.delete(id);
      } else {
        queue.adds.delete(id);
        if (before) queue.removes.add(id);
        else queue.removes.delete(id);
      }
    }

    if (queue && (queue.adds.size || queue.removes.size)) {
      pendingRef.current.set(page, queue);
      const existing = debounceTimersRef.current.get(page);
      if (existing) clearTimeout(existing);
      debounceTimersRef.current.set(page, setTimeout(() => {
        debounceTimersRef.current.delete(page);
        void flushPage(page);
      }, 1000));
    } else {
      pendingRef.current.delete(page);
      const existing = debounceTimersRef.current.get(page);
      if (existing) clearTimeout(existing);
      debounceTimersRef.current.delete(page);
    }
    refresh();
  }

  function commitAction(page: number, added: Stroke[], removed: Stroke[]) {
    const removedIds = new Set(removed.map((stroke) => stroke.id));
    let next = (strokesRef.current.get(page) ?? []).filter((stroke) => !removedIds.has(stroke.id));
    for (const stroke of added) {
      const index = next.findIndex((item) => item.id === stroke.id);
      if (index === -1) next = [...next, stroke];
      else next = next.map((item, itemIndex) => itemIndex === index ? stroke : item);
    }
    strokesRef.current.set(page, next);
    const affectedIds = new Set([...added.map(({ id }) => id), ...removed.map(({ id }) => id)]);
    enqueueDiff(page, affectedIds);

    undoRef.current = [...undoRef.current, { page, added: [...added], removed: [...removed] }].slice(-100);
    redoRef.current = [];
    renderLayer(page);
    refresh();
  }

  function takeBatch(page: number): OpsBatch | null {
    const queue = pendingRef.current.get(page);
    if (!queue) return null;
    const addEntries = [...queue.adds.entries()].slice(0, MAX_OPS_PER_REQUEST);
    const removeEntries = [...queue.removes].slice(0, MAX_OPS_PER_REQUEST - addEntries.length);
    for (const [id] of addEntries) queue.adds.delete(id);
    for (const id of removeEntries) queue.removes.delete(id);
    if (!queue.adds.size && !queue.removes.size) pendingRef.current.delete(page);
    return { add: addEntries.map(([, stroke]) => stroke), remove: removeEntries };
  }

  function mergeBatch(page: number, batch: OpsBatch) {
    const projected = projectedRef.current.get(page) ?? acknowledgedRef.current.get(page) ?? [];
    projectedRef.current.set(page, applyOps(projected, batch));
  }

  function scheduleRetry(page: number) {
    if (retryTimersRef.current.has(page)) return;
    const attempt = retryCountRef.current.get(page) ?? 0;
    const delay = RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)]!;
    retryCountRef.current.set(page, attempt + 1);
    retryTimersRef.current.set(page, setTimeout(() => {
      retryTimersRef.current.delete(page);
      void flushPage(page);
    }, delay));
  }

  async function sendBatch(page: number, batch: OpsBatch): Promise<Response> {
    const body = JSON.stringify(batch);
    const request: RequestInit = {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body,
      cache: "no-store",
    };
    const url = `/api/materials/${materialId}/annotations/${page}`;
    if (body.length > KEEPALIVE_BODY_LIMIT) return fetch(url, request);
    try {
      return await fetch(url, { ...request, keepalive: true });
    } catch {
      return fetch(url, request);
    }
  }

  async function flushPage(page: number): Promise<void> {
    if (inFlightRef.current.has(page)) {
      return;
    }
    const existingTimer = debounceTimersRef.current.get(page);
    if (existingTimer) clearTimeout(existingTimer);
    debounceTimersRef.current.delete(page);
    const retryTimer = retryTimersRef.current.get(page);
    if (retryTimer) clearTimeout(retryTimer);
    retryTimersRef.current.delete(page);

    const batch = retryBatchesRef.current.get(page) ?? takeBatch(page);
    if (!batch || (!batch.add.length && !batch.remove.length)) return;
    if (retryBatchesRef.current.get(page) === batch) retryBatchesRef.current.delete(page);
    else mergeBatch(page, batch);

    inFlightRef.current.add(page);
    refresh();
    const task = (async () => {
      try {
        const response = await sendBatch(page, batch);
        if (response.ok) {
          const acknowledged = acknowledgedRef.current.get(page) ?? [];
          acknowledgedRef.current.set(page, applyOps(acknowledged, batch));
          retryCountRef.current.delete(page);
          if (!disposedRef.current) setError(null);
          return true;
        }
        if (response.status >= 400 && response.status < 500) {
          retryBatchesRef.current.delete(page);
          pendingRef.current.delete(page);
          retryCountRef.current.delete(page);
          const acknowledged = [...(acknowledgedRef.current.get(page) ?? [])];
          projectedRef.current.set(page, acknowledged);
          strokesRef.current.set(page, acknowledged);
          undoRef.current = undoRef.current.filter((entry) => entry.page !== page);
          redoRef.current = redoRef.current.filter((entry) => entry.page !== page);
          const body = await response.json().catch(() => null) as { error?: { code?: string } } | null;
          if (!disposedRef.current) {
            setError(response.status === 413 || body?.error?.code === "too_large"
              ? "annotationTooLarge"
              : response.status === 409 || body?.error?.code === "too_many_strokes"
                ? "tooManyStrokes"
                : response.status === 400
                  ? "annotationInvalid"
                  : "annotationError");
          }
          renderLayer(page);
          return false;
        }
        retryBatchesRef.current.set(page, batch);
        scheduleRetry(page);
        return false;
      } catch {
        retryBatchesRef.current.set(page, batch);
        scheduleRetry(page);
        return false;
      } finally {
        inFlightRef.current.delete(page);
        inFlightTasksRef.current.delete(page);
        refresh();
      }
    })();
    inFlightTasksRef.current.set(page, task.then(() => undefined));
    const succeeded = await task;
    if (succeeded && (retryBatchesRef.current.has(page) || pendingRef.current.has(page))) {
      void flushPage(page);
    }
  }

  function flushPending() {
    const pages = new Set([...pendingRef.current.keys(), ...retryBatchesRef.current.keys()]);
    for (const page of pages) {
      const inFlightTask = inFlightTasksRef.current.get(page);
      if (inFlightTask) {
        void inFlightTask.then(() => {
          if (retryBatchesRef.current.has(page) || pendingRef.current.has(page)) void flushPage(page);
        });
      } else {
        void flushPage(page);
      }
    }
  }
  commitActionRef.current = commitAction;
  flushPendingRef.current = flushPending;

  function undo() {
    const entry = undoRef.current.pop();
    if (!entry) return;
    const inverseAdded = entry.removed;
    const inverseRemoved = entry.added;
    const removedIds = new Set(inverseRemoved.map(({ id }) => id));
    let next = (strokesRef.current.get(entry.page) ?? []).filter((stroke) => !removedIds.has(stroke.id));
    for (const stroke of inverseAdded) {
      const index = next.findIndex((item) => item.id === stroke.id);
      if (index === -1) next = [...next, stroke];
      else next = next.map((item, itemIndex) => itemIndex === index ? stroke : item);
    }
    strokesRef.current.set(entry.page, next);
    enqueueDiff(entry.page, new Set([...inverseAdded.map(({ id }) => id), ...inverseRemoved.map(({ id }) => id)]));
    redoRef.current = [...redoRef.current, entry].slice(-100);
    renderLayer(entry.page);
    refresh();
  }

  function redo() {
    const entry = redoRef.current.pop();
    if (!entry) return;
    const removedIds = new Set(entry.removed.map(({ id }) => id));
    let next = (strokesRef.current.get(entry.page) ?? []).filter((stroke) => !removedIds.has(stroke.id));
    for (const stroke of entry.added) {
      const index = next.findIndex((item) => item.id === stroke.id);
      if (index === -1) next = [...next, stroke];
      else next = next.map((item, itemIndex) => itemIndex === index ? stroke : item);
    }
    strokesRef.current.set(entry.page, next);
    enqueueDiff(entry.page, new Set([...entry.added.map(({ id }) => id), ...entry.removed.map(({ id }) => id)]));
    undoRef.current = [...undoRef.current, entry].slice(-100);
    renderLayer(entry.page);
    refresh();
  }

  const connect = useCallback((root: HTMLElement, eventBus: AnnotationEventBus, getPageView: GetPageView) => {
    eventBusCleanupRef.current?.();
    viewerRootRef.current = root;
    const onPageRendered = (event: Record<string, unknown>) => {
      const page = Number(event.pageNumber);
      if (!Number.isInteger(page)) return;
      ensureLayer(page, event.source as PageView | undefined);
    };
    eventBus.on("pagerendered", onPageRendered);
    const cleanup = () => {
      eventBus.off("pagerendered", onPageRendered);
      if (eventBusCleanupRef.current === cleanup) eventBusCleanupRef.current = null;
    };
    eventBusCleanupRef.current = cleanup;
    root.querySelectorAll<HTMLElement>(".page[data-page-number]").forEach((pageElement) => {
      const page = Number(pageElement.dataset.pageNumber);
      if (Number.isInteger(page)) ensureLayer(page, getPageView(page - 1), pageElement);
    });

    if (!loadedRef.current) {
      loadedRef.current = true;
      void (async () => {
        try {
          let after: number | null = 0;
          while (after !== null) {
            const response = await fetch(`/api/materials/${materialId}/annotations?after=${after}`, { cache: "no-store" });
            if (!response.ok) throw new Error("Could not load annotations");
            const result = await response.json() as {
              pages: Array<{ page: number; version: number; strokes: Stroke[] }>;
              nextPage: number | null;
            };
            for (const item of result.pages) {
              if (!Number.isInteger(item.page) || item.page < 1 || !Array.isArray(item.strokes)) continue;
              const strokes = [...item.strokes];
              strokesRef.current.set(item.page, strokes);
              acknowledgedRef.current.set(item.page, [...strokes]);
              projectedRef.current.set(item.page, [...strokes]);
            }
            after = result.nextPage;
          }
          if (disposedRef.current) return;
          availableRef.current = true;
          loadFailedRef.current = false;
          setAvailable(true);
          setLoadFailed(false);
          renderAllLayers();
          refresh();
        } catch {
          if (disposedRef.current) return;
          availableRef.current = false;
          loadFailedRef.current = true;
          setAvailable(false);
          setLoadFailed(true);
          setActiveState(false);
          activeRef.current = false;
          refresh();
        }
      })();
    }
    return cleanup;
  }, [ensureLayer, materialId, refresh, renderAllLayers]);

  const setActive = useCallback((next: boolean | ((active: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(activeRef.current) : next;
    activeRef.current = value;
    setActiveState(value);
    renderAllLayers();
  }, [renderAllLayers]);

  const setTool = useCallback((next: AnnotationTool) => {
    toolRef.current = next;
    setToolState(next);
    if (next === "pen" && !PEN_COLORS.includes(colorRef.current as typeof PEN_COLORS[number])) {
      colorRef.current = PEN_COLORS[0];
      setColorState(PEN_COLORS[0]);
    } else if (next === "highlighter" && !HIGHLIGHT_COLORS.includes(colorRef.current as typeof HIGHLIGHT_COLORS[number])) {
      colorRef.current = HIGHLIGHT_COLORS[0];
      setColorState(HIGHLIGHT_COLORS[0]);
    }
  }, []);

  const setColor = useCallback((next: string) => {
    colorRef.current = next;
    setColorState(next);
  }, []);

  useEffect(() => {
    disposedRef.current = false;
    const onPageHide = () => flushPendingRef.current();
    const debounceTimers = debounceTimersRef.current;
    const retryTimers = retryTimersRef.current;
    window.addEventListener("pagehide", onPageHide);
    return () => {
      disposedRef.current = true;
      window.removeEventListener("pagehide", onPageHide);
      eventBusCleanupRef.current?.();
      eventBusCleanupRef.current = null;
      flushPendingRef.current();
      for (const timer of debounceTimers.values()) clearTimeout(timer);
      for (const timer of retryTimers.values()) clearTimeout(timer);
      debounceTimers.clear();
      retryTimers.clear();
      viewerRootRef.current = null;
    };
  }, []);

  const colors = tool === "pen" ? PEN_COLORS : tool === "highlighter" ? HIGHLIGHT_COLORS : [];
  return {
    active,
    available,
    colors,
    color,
    connect,
    error,
    hasPending: hasPendingState,
    loadFailed,
    redo,
    canRedo: historyState.canRedo,
    canUndo: historyState.canUndo,
    setActive,
    setColor,
    setTool,
    tool,
    undo,
  };
}
