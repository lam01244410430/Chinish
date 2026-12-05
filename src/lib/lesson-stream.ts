import { ClientApiError } from "./api";

/** A grade is usable immediately. A missing save acknowledgement is always retryable. */
export async function readLessonStream<T>(response: Response, onGrade: (grade: T) => void, onSaved?: (saved: T) => void) {
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ClientApiError(response.status, data?.error?.code ?? "request_failed", data?.error?.message ?? "request_failed");
  }
  if (!response.body) throw new Error("request_failed");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let saved = false;
  let graded = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let newline: number;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const event = JSON.parse(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        if (event.type === "grade") { graded = true; onGrade(event.data as T); }
        if (event.type === "saved") { saved = true; if (event.data != null) onSaved?.(event.data as T); }
        if (event.type === "error") throw new ClientApiError(409, event.code ?? "save_failed", "save_failed");
      }
      if (done) break;
    }
    if (!graded || !saved) throw new Error("save_failed");
  } finally { reader.releaseLock(); }
}

export async function requestLesson<T>(url: string, body: unknown, onGrade: (grade: T) => void, onSaved?: (saved: T) => void) {
  const response = await fetch(url, {
    method: "POST", headers: { "content-type": "application/json", accept: "application/x-ndjson" }, body: JSON.stringify(body),
  });
  await readLessonStream(response, onGrade, onSaved);
}
