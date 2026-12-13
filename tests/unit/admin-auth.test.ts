import { beforeEach, describe, expect, it, vi } from "vitest";
import { hasPermission } from "@/lib/admin-permissions";

const { auth, findUnique } = vi.hoisted(() => ({ auth: vi.fn(), findUnique: vi.fn() }));
vi.mock("@/server/auth", () => ({ auth }));
vi.mock("@/server/db", () => ({ db: { user: { findUnique } } }));

import { requireAdmin, requirePermission } from "@/server/admin-auth";
import { resolveAdminRole } from "@/server/admin-access";

const user = { id: "account-1", role: "USER", status: "ACTIVE", name: "Learner", email: "learner@example.test" } as const;

describe("admin permissions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    auth.mockResolvedValue({ user: { id: user.id } });
    findUnique.mockResolvedValue(user);
  });

  it("checks current database privileges, not role claims", async () => {
    auth.mockResolvedValue({ user: { id: user.id, role: "ADMIN" } });
    await expect(requireAdmin()).rejects.toMatchObject({ status: 403 });
    findUnique.mockResolvedValue({ ...user, role: "ADMIN" });
    await expect(requireAdmin()).resolves.toEqual({ id: user.id, name: user.name, email: user.email, role: "ADMIN" });
  });

  it("distinguishes unauthenticated and deleted accounts from a denied user", async () => {
    await expect(requirePermission("community")).rejects.toMatchObject({ status: 403 });
    findUnique.mockResolvedValue(null);
    await expect(requirePermission("community")).rejects.toMatchObject({ status: 401 });
    auth.mockResolvedValue(null);
    await expect(requirePermission("community")).rejects.toMatchObject({ status: 401 });
  });

  it("limits moderators to community and workspace", async () => {
    findUnique.mockResolvedValue({ ...user, role: "MODERATOR" });
    await expect(requirePermission("community")).resolves.toMatchObject({ role: "MODERATOR" });
    await expect(requirePermission("workspace")).resolves.toMatchObject({ role: "MODERATOR" });
    await expect(requirePermission("dictionary")).rejects.toMatchObject({ status: 403 });
    expect(hasPermission("MODERATOR", "users")).toBe(false);
  });

  it("reads exact allowlist IDs and makes suspension override every grant", async () => {
    expect(resolveAdminRole(user, "backup, account-1 ", user.id)).toBe("ADMIN");
    expect(resolveAdminRole(user, "account-10", user.id)).toBe("MODERATOR");
    expect(resolveAdminRole({ ...user, role: "ADMIN", status: "SUSPENDED" }, user.id, user.id)).toBe("USER");
    findUnique.mockResolvedValue({ ...user, role: "ADMIN", status: "SUSPENDED" });
    await expect(requireAdmin()).rejects.toMatchObject({ status: 403 });
  });
});
