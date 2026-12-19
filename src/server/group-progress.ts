import { Prisma } from "@prisma/client";
import { db } from "./db";

const WEEK_MS = 7 * 86_400_000;

export function utcWeekStart(now = new Date()) {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const offset = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - offset * 86_400_000);
}

export function utcWeekEnd(now = new Date()) {
  return new Date(utcWeekStart(now).getTime() + WEEK_MS);
}

export type GroupStudyAggregate = { groupId: string; weeklySeconds: number; activeUsers: number };

/** Weekly seconds for many groups, counting only activity after each member joined. */
export async function queryGroupStudyAggregates(groupIds: string[], now = new Date()): Promise<Map<string, GroupStudyAggregate>> {
  if (!groupIds.length) return new Map();
  const weekStart = utcWeekStart(now);
  const weekEnd = utcWeekEnd(now);
  const activeCutoff = new Date(now.getTime() - 90_000);
  const rows = await db.$queryRaw<Array<{ groupId: string; weeklySeconds: number; activeUsers: number }>>(Prisma.sql`
    SELECT m.group_id AS "groupId",
      COALESCE(SUM(s.seconds), 0)::integer AS "weeklySeconds",
      COUNT(DISTINCT s.user_id) FILTER (WHERE s.occurred_at >= ${activeCutoff})::integer AS "activeUsers"
    FROM study_group_member m
    LEFT JOIN study_time_segment s
      ON s.user_id = m.user_id
     AND s.occurred_at >= m.joined_at
     AND s.occurred_at >= ${weekStart}
     AND s.occurred_at < ${weekEnd}
    WHERE m.group_id IN (${Prisma.join(groupIds)})
    GROUP BY m.group_id
  `);
  return new Map(rows.map((row) => [row.groupId, row]));
}

export async function countDistinctActiveUsersInGroups(groupIds: string[], now = new Date()): Promise<number> {
  if (!groupIds.length) return 0;
  const cutoff = new Date(now.getTime() - 90_000);
  const rows = await db.$queryRaw<Array<{ count: number }>>(Prisma.sql`
    SELECT COUNT(DISTINCT s.user_id)::integer AS count
    FROM study_time_segment s
    JOIN study_group_member m ON m.user_id = s.user_id
    WHERE m.group_id IN (${Prisma.join(groupIds)}) AND s.occurred_at >= ${cutoff}
  `);
  return rows[0]?.count ?? 0;
}

export type MemberStudyAggregate = { userId: string; weeklySeconds: number; sessions: number; lastActiveAt: Date | null };

/** Per-member weekly seconds for one group, counting only activity after each member joined. */
export async function queryMemberStudyAggregates(groupId: string, now = new Date()): Promise<Map<string, MemberStudyAggregate>> {
  const weekStart = utcWeekStart(now);
  const weekEnd = utcWeekEnd(now);
  const rows = await db.$queryRaw<Array<{ userId: string; weeklySeconds: number; sessions: number; lastActiveAt: Date | null }>>(Prisma.sql`
    SELECT m.user_id AS "userId",
      COALESCE(SUM(s.seconds), 0)::integer AS "weeklySeconds",
      COUNT(DISTINCT s.client_id)::integer AS "sessions",
      MAX(s.occurred_at) AS "lastActiveAt"
    FROM study_group_member m
    LEFT JOIN study_time_segment s
      ON s.user_id = m.user_id
     AND s.occurred_at >= m.joined_at
     AND s.occurred_at >= ${weekStart}
     AND s.occurred_at < ${weekEnd}
    WHERE m.group_id = ${groupId}
    GROUP BY m.user_id
  `);
  return new Map(rows.map((row) => [row.userId, row]));
}

export function studyPresence(lastActiveAt: Date | null, now = new Date()): "studying" | "recent" | null {
  if (!lastActiveAt) return null;
  const age = now.getTime() - lastActiveAt.getTime();
  if (age <= 90_000) return "studying";
  if (age <= 15 * 60_000) return "recent";
  return null;
}

export const minutesOf = (seconds: number) => Math.floor(seconds / 60);
