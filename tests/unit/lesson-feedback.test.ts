import { it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(), update: vi.fn(), queryRaw: vi.fn(), findMany: vi.fn(),
}));
vi.mock("@/server/db", () => ({ db: {
  $queryRaw: mocks.queryRaw, lessonAttempt: { findFirst: mocks.findFirst, update: mocks.update }, word: { findMany: mocks.findMany },
} }));
import { answerExercise } from "@/server/lessons";

it("returns DB word details for the correct and chosen options after grading", async () => {
  mocks.findFirst.mockResolvedValue({ id: "a", answers: {}, exercises: {
    keys: [{ type: "hanzi_to_pinyin", correct: "right", wordIds: ["right"] }],
    exercises: [{ index: 0, type: "hanzi_to_pinyin", options: [{ id: "right" }, { id: "chosen" }] }],
  } });
  mocks.queryRaw.mockResolvedValue([{ answers: { 0: { answer: "chosen", correct: false } } }]);
  mocks.findMany.mockResolvedValue([{ id: "right", simplified: "学", pinyinMarks: "xué", meaningEn: ["study"], meaningVi: [] }]);
  const result = await answerExercise("u", "l", "a", 0, "chosen");
  expect(result).toMatchObject({ correct: false, explanation: { words: [{ id: "right", simplified: "学", pinyin: "xué", meaningEn: ["study"], meaningVi: [] }] } });
  expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ["right", "chosen"] } } }));
});
