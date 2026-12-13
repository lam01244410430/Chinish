import { beforeEach, describe, expect, it, vi } from "vitest";

const { tx, transaction, findMany } = vi.hoisted(() => {
  const tx = {
    user: { findUnique: vi.fn(), count: vi.fn(), update: vi.fn() },
    session: { deleteMany: vi.fn() },
    adminAuditLog: { create: vi.fn() },
  };
  return { tx, transaction: vi.fn((operation: (client: typeof tx) => unknown) => operation(tx)), findMany: vi.fn() };
});
vi.mock("@/server/db", () => ({ db: { $transaction: transaction, user: { findMany } } }));

import { changeAdminUser, listAdminUsers, userFilters } from "@/server/admin-users";

const actor = { id: "actor", role: "ADMIN", status: "ACTIVE" };
const learner = { id: "learner", role: "USER", status: "ACTIVE" };

it("escapes LIKE metacharacters for names and emails but keeps exact user IDs unchanged", async () => {
  const q = "name_%\\value";
  const contains = "name\\_\\%\\\\value";
  findMany.mockResolvedValue([]);
  await listAdminUsers(userFilters.parse({ q }));
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ OR: [
      { id: q },
      { name: { contains, mode: "insensitive" } },
      { email: { contains, mode: "insensitive" } },
    ] }),
  }));
});

describe("account administration guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tx.user.findUnique.mockImplementation(async ({ where }) => where.id === actor.id ? actor : learner);
    tx.user.count.mockResolvedValue(0);
  });

  it("does not demote the last active admin", async () => {
    await expect(changeAdminUser(actor.id, actor.id, { type: "role", role: "USER" }))
      .rejects.toMatchObject({ code: "last_admin" });
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.adminAuditLog.create).not.toHaveBeenCalled();
  });

  it("does not let an admin lock themself out even with another admin", async () => {
    tx.user.count.mockResolvedValue(1);
    await expect(changeAdminUser(actor.id, actor.id, { type: "status", status: "SUSPENDED" }))
      .rejects.toMatchObject({ code: "self_lockout" });
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(tx.adminAuditLog.create).not.toHaveBeenCalled();
  });

  it("revokes sessions and audits suspension in the same transaction", async () => {
    await changeAdminUser(actor.id, learner.id, { type: "status", status: "SUSPENDED" });
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: learner.id },
      data: { role: "USER", status: "SUSPENDED", sessionVersion: { increment: 1 } },
    });
    expect(tx.session.deleteMany).toHaveBeenCalledWith({ where: { userId: learner.id } });
    expect(tx.adminAuditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { actorId: actor.id, action: "users.status", targetType: "user", targetId: learner.id,
        metadata: { from: "ACTIVE", to: "SUSPENDED" } },
    }));
  });
});
