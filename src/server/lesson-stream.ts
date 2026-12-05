import { NextResponse } from "next/server";
import { ApiError } from "./errors";

/** Keep the request alive until persistence ends, but flush the server grade first. */
export function lessonStream<T>(grade: T, persist: () => Promise<unknown>) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let connected = true;
      const send = (event: unknown) => {
        if (!connected) return;
        try { controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`)); }
        catch { connected = false; }
      };
      send({ type: "grade", data: grade });
      try {
        const saved = await persist();
        send({ type: "saved", data: saved });
      } catch (error) {
        console.error("Lesson persistence failed", error);
        send({ type: "error", code: error instanceof ApiError ? error.code : "save_failed" });
      } finally {
        if (connected) { try { controller.close(); } catch { /* The browser disconnected. */ } }
      }
    },
  });
  return new NextResponse(stream, { headers: {
    "content-type": "application/x-ndjson", "cache-control": "no-store, no-transform", "x-accel-buffering": "no",
  } });
}
