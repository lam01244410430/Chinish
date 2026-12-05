import { beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ signedIn: true, visible: true }));
vi.mock("@/server/api", () => ({ requireUser: async () => {
  if (!state.signedIn) throw new Error("Sign in required");
  return "session-user";
} }));
vi.mock("@/server/db", () => ({ db: { user: { update: async ({ where, data }: { where: { id: string }; data: { showOnLeaderboard: boolean } }) => {
  if (where.id !== "session-user") throw new Error("Wrong account");
  state.visible = data.showOnLeaderboard;
} } } }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: () => {}, revalidateTag: () => {} }));
import { setLeaderboardVisibility } from "@/app/profile/actions";
beforeEach(() => { state.signedIn = true; state.visible = true; });
it("updates only the authenticated account's visibility", async () => {
  await setLeaderboardVisibility(false);
  expect(state.visible).toBe(false);
  await setLeaderboardVisibility(true);
  expect(state.visible).toBe(true);
});
it("rejects unsigned preference changes", async () => {
  state.signedIn = false;
  await expect(setLeaderboardVisibility(false)).rejects.toThrow("Sign in required");
  expect(state.visible).toBe(true);
});
it("rejects non-boolean preference payloads", async () => {
  await expect(setLeaderboardVisibility("false" as unknown as boolean)).rejects.toThrow();
  expect(state.visible).toBe(true);
});
