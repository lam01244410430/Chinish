import { expect, it, vi } from "vitest";
import { lessonStream } from "@/server/lesson-stream";
import { readLessonStream } from "@/lib/lesson-stream";

it("shows the server grade before persistence finishes", async () => {
  let save!: () => void;
  const pending = new Promise<void>((resolve) => { save = resolve; });
  const response = lessonStream({ correct: true }, () => pending);
  let shown!: () => void;
  const visible = new Promise<void>((resolve) => { shown = resolve; });
  const receive = vi.fn(() => shown());
  let completed = false;
  const reading = readLessonStream(response, receive).then(() => { completed = true; });
  await visible;
  expect(receive).toHaveBeenCalledWith({ correct: true });
  expect(completed).toBe(false);
  save();
  await reading;
  expect(completed).toBe(true);
});

it("reports save failures after feedback, allowing the same payload to be retried", async () => {
  const receive = vi.fn();
  const response = lessonStream({ correct: false }, async () => { throw new Error("DB unavailable"); });
  await expect(readLessonStream(response, receive)).rejects.toThrow("save_failed");
  expect(receive).toHaveBeenCalledWith({ correct: false });
});

it("preserves an attempt-closed response before feedback", async () => {
  const response = new Response(JSON.stringify({ error: { code: "attempt_closed", message: "Attempt is already submitted" } }), { status: 409 });
  await expect(readLessonStream(response, () => {})).rejects.toMatchObject({ code: "attempt_closed" });
});

it("preserves an attempt-closed error after feedback when submission wins the save race", async () => {
  const { ApiError } = await import("@/server/errors");
  const response = lessonStream({ correct: false }, async () => { throw new ApiError(409, "attempt_closed", "Attempt is already submitted"); });
  await expect(readLessonStream(response, () => {})).rejects.toMatchObject({ code: "attempt_closed" });
});
