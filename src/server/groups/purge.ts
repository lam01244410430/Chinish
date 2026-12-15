import type { Prisma } from "@prisma/client";

export async function purgeGroup(tx: Prisma.TransactionClient, groupId: string): Promise<void> {
  await tx.studyGroup.deleteMany({ where: { id: groupId } });
}
