import { beforeEach, describe, expect, it, vi } from "vitest";

const { authConfig, authorizeConfig, findUnique, compare } = vi.hoisted(() => ({
  authConfig: vi.fn(), authorizeConfig: vi.fn(), findUnique: vi.fn(), compare: vi.fn(),
}));
vi.mock("next-auth", () => ({ default: authConfig.mockReturnValue({}) }));
vi.mock("next-auth/providers/credentials", () => ({ default: authorizeConfig }));
vi.mock("@auth/prisma-adapter", () => ({ PrismaAdapter: vi.fn() }));
vi.mock("bcryptjs", () => ({ default: { compare } }));
vi.mock("@/server/db", () => ({ db: { user: { findUnique } } }));

import "@/server/auth";

const { authorize } = authorizeConfig.mock.calls[0]![0];
const { jwt } = authConfig.mock.calls[0]![0].callbacks;
const user = {
  id: "learner", email: "learner@example.test", name: "Learner", passwordHash: "test-hash",
  status: "ACTIVE", sessionVersion: 0,
};

describe("credentials and JWT invalidation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findUnique.mockResolvedValue(user);
    compare.mockResolvedValue(true);
  });

  it("does not permit a suspended account to sign in", async () => {
    findUnique.mockResolvedValue({ ...user, status: "SUSPENDED" });
    await expect(authorize({ email: user.email, password: "test-password" })).resolves.toBeNull();
    expect(compare).not.toHaveBeenCalled();
  });

  it("rejects active tokens when suspended and never revives them on reactivation", async () => {
    const account = await authorize({ email: user.email, password: "test-password" });
    const token = await jwt({ token: {}, user: account });
    expect(token).toEqual({ sub: user.id, sessionVersion: 0 });
    findUnique.mockResolvedValue({ ...user, status: "SUSPENDED", sessionVersion: 1 });
    await expect(jwt({ token })).resolves.toBeNull();
    findUnique.mockResolvedValue({ ...user, sessionVersion: 1 });
    await expect(jwt({ token })).resolves.toBeNull();
    await expect(jwt({ token: { sub: user.id } })).resolves.toBeNull();
    const nextAccount = await authorize({ email: user.email, password: "test-password" });
    await expect(jwt({ token: {}, user: nextAccount })).resolves.toEqual({ sub: user.id, sessionVersion: 1 });
  });
});
