import type { Page } from "@playwright/test";
import type { ExerciseKey } from "../../src/server/types";

/** Answers the visible lesson question. Arrange keys contain the target Hanzi string. */
export async function answerLessonQuestion(page: Page, key: ExerciseKey, wrong = false) {
  if (key.type === "matching") {
    const left = Object.keys(key.pairs);
    for (let i = 0; i < left.length; i++) {
      await page.locator(`[data-left="${left[i]}"]`).click();
      await page.locator(`[data-right="${key.pairs[left[(i + (wrong ? 1 : 0)) % left.length]!]}"]`).click();
    }
    return;
  }
  if (key.type === "arrange_chars") {
    const correct = key.correct;
    const sequence = wrong && correct.length > 1 ? correct.slice(1) + correct[0] : correct;
    for (const char of [...sequence]) {
      await page.getByTestId("arrange-bank").getByRole("button", { name: char, exact: true }).first().click();
    }
    return;
  }
  const quiz = page.getByTestId("lesson-quiz");
  const options = await quiz.locator("[data-option]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-option")!));
  await page.locator(`[data-option="${wrong ? options.find((id) => id !== key.correct)! : key.correct}"]`).click();
}

/** Gives any complete answer when the test only needs to submit the exercise. */
export async function answerVisibleLessonQuestion(page: Page) {
  const quiz = page.getByTestId("lesson-quiz");
  const type = await quiz.getAttribute("data-type");
  if (type === "arrange_chars") {
    const bank = quiz.getByTestId("arrange-bank");
    while (await bank.getByRole("button").count()) await bank.getByRole("button").first().click();
  } else if (type === "matching") {
    const left = await quiz.locator("[data-left]").all();
    const right = await quiz.locator("[data-right]").all();
    for (let i = 0; i < left.length; i++) { await left[i]!.click(); await right[i]!.click(); }
  } else {
    await quiz.locator("[data-option]").first().click();
  }
}
