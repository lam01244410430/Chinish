import { beforeEach, describe, expect, it, vi } from "vitest";

const { authConfig, authorizeConfig, findUnique, update, compare, tx } = vi.hoisted(() => {
  const findUnique = vi.fn();
  const update = vi.fn();
  const tx = { user: { findUnique, update }, session: { deleteMany: vi.fn() }, adminAuditLog: { create: vi.fn() } };
  return { authConfig: vi.fn(), authorizeConfig: vi.fn(), findUnique, update, compare: vi.fn(), tx };
});
vi.mock("next-auth", () => ({ default: authConfig.mockReturnValue({}) }));
vi.mock("next-auth/providers/credentials", () => ({ default: authorizeConfig }));
vi.mock("@auth/prisma-adapter", () => ({ PrismaAdapter: vi.fn() }));
vi.mock("bcryptjs", () => ({ default: { compare } }));
vi.mock("@/server/db", () => ({ db: { user: { findUnique }, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } }));

import { changeAdminUser } from "@/server/admin-users";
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
    expect(compare).toHaveBeenCalledWith("test-password", user.passwordHash);
  });

  it.each([
    ["missing", null],
    ["passwordless", { ...user, passwordHash: null }],
  ])("verifies against a cost-10 bcrypt hash but rejects a %s account", async (_, account) => {
    findUnique.mockResolvedValue(account);
    await expect(authorize({ email: user.email, password: "test-password" })).resolves.toBeNull();
    expect(compare).toHaveBeenCalledExactlyOnceWith("test-password", expect.stringMatching(/^\$2b\$10\$[./A-Za-z0-9]{53}$/));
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

  it("does not revive legacy JWTs when reactivating an account suspended before session versioning", async () => {
    const admin = { id: "admin", role: "ADMIN", status: "ACTIVE" };
    const learner = { ...user, role: "USER", status: "SUSPENDED", sessionVersion: 0 };
    findUnique.mockImplementation(async ({ where }) => where.id === admin.id ? admin : learner);
    update.mockImplementation(async ({ data }) => {
      learner.status = data.status;
      learner.sessionVersion += data.sessionVersion?.increment ?? 0;
    });
    const token = { sub: learner.id };
    await expect(jwt({ token })).resolves.toBeNull();
    await changeAdminUser(admin.id, learner.id, { type: "status", status: "ACTIVE" });
    await expect(jwt({ token })).resolves.toBeNull();
    await expect(jwt({ token: { ...token, sessionVersion: 0 } })).resolves.toBeNull();
    const account = await authorize({ email: learner.email, password: "test-password" });
    await expect(jwt({ token: {}, user: account })).resolves.toEqual({ ...token, sessionVersion: 1 });
  });
});
