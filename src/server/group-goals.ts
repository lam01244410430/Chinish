import type { GroupGoalUnit, Prisma } from "@prisma/client";
import { db } from "./db";
import { utcWeekStart } from "./groups/week";

type Tx = Prisma.TransactionClient;
type Credit = { kind: GroupGoalUnit; sourceKey: string; seconds?: number };

export function getEffectiveGroupGoal(groupId: string, weekStart: Date, tx: Tx = db) {
  return tx.groupGoal.findFirst({
    where: { groupId, weekStart: { lte: weekStart } },
    orderBy: { weekStart: "desc" },
    select: { unit: true, target: true },
  });
}

export async function lockCreditGroup(tx: Tx, userId: string, now: Date) {
  const where = { userId, leftAt: null, joinedAt: { lt: now } };
  for (;;) {
    const membership = await tx.groupMember.findFirst({ where, select: { id: true, groupId: true } });
    if (!membership) return null;
    // Membership changes and deletion take an exclusive lock on this row.
    const [group] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM study_group WHERE id = ${membership.groupId} FOR KEY SHARE
    `;
    if (group && await tx.groupMember.findFirst({ where: { id: membership.id, ...where }, select: { id: true } })) {
      return group.id;
    }
  }
}

export async function recordGroupCredits(tx: Tx, groupId: string | null, userId: string, now: Date, credits: Credit[]) {
  if (!groupId) return;
  await tx.groupCredit.createMany({
    data: credits.map((credit) => ({ ...credit, groupId, userId, weekStart: utcWeekStart(now) })),
    skipDuplicates: true,
  });
}

export async function getWeeklyProgress(groupId: string, weekStart: Date) {
  return db.$transaction(async (tx) => {
    const goal = await getEffectiveGroupGoal(groupId, weekStart, tx);
    const [members, credits] = await Promise.all([
      tx.groupMember.findMany({
        where: { groupId },
        orderBy: { userId: "asc" },
        select: { userId: true, alias: true, joinedAt: true, leftAt: true, user: { select: { name: true } } },
      }),
      goal ? tx.groupCredit.groupBy({
        by: ["userId"],
        where: { groupId, weekStart, kind: goal.unit },
        _count: { _all: true },
        _sum: { seconds: true },
      }) : [],
    ]);
    const minutes = goal?.unit === "MINUTES";
    const display = (value: number) => minutes ? Math.floor(value / 60) : value;
    const values = new Map(credits.map((credit) => [credit.userId, minutes ? credit._sum.seconds ?? 0 : credit._count._all]));
    const total = display([...values.values()].reduce((sum, value) => sum + value, 0));
    // Departed members keep the minutes they earned while in the group: the
    // weekly total already includes them, so they stay on the board (dimmed in
    // the UI) instead of making the total look wrong. Departed members without
    // any credit this week are omitted. Membership history can contain several
    // rows for one user after a rejoin; show that user once, using their newest
    // membership row so a rejoined member is not also marked departed.
    const latestMemberships = new Map<string, (typeof members)[number]>();
    for (const member of members) {
      const current = latestMemberships.get(member.userId);
      if (!current || member.joinedAt > current.joinedAt) latestMemberships.set(member.userId, member);
    }
    const ranked = [...latestMemberships.values()]
      .map(({ userId, alias, leftAt, user }) => ({
        userId, alias, name: user.name, value: display(values.get(userId) ?? 0), departed: leftAt !== null,
      }))
      .filter((member) => !member.departed || member.value > 0)
      .sort((a, b) => b.value - a.value);
    let rank = 0;
    const ranks = Object.fromEntries(ranked.map(({ userId, value }, index) => {
      if (ranked[index - 1]?.value !== value) rank = index + 1;
      return [userId, rank];
    }));
    return { goal, total, members: ranked, ranks };
  }, { isolationLevel: "RepeatableRead" });
}
