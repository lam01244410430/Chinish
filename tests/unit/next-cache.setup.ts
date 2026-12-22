import { vi } from "vitest";

vi.mock("next/cache", () => ({
  unstable_cache: <T>(callback: T) => callback,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));
