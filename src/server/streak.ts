const DAY_MS = 86_400_000;

export const utcDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

const dayDiff = (a: Date, b: Date) => Math.round((utcDay(a).getTime() - utcDay(b).getTime()) / DAY_MS);

/** Streak after an activity at `now`. One activity per UTC day keeps it alive; a missed UTC day resets it. */
export function nextStreak(current: number, lastActive: Date | null, now: Date): number {
  if (!lastActive) return 1;
  const diff = dayDiff(now, lastActive);
  if (diff <= 0) return Math.max(current, 1);
  return diff === 1 ? current + 1 : 1;
}

/** Streak to show at `now`: zero once a full UTC day has been missed. */
export function visibleStreak(current: number, lastActive: Date | null, now: Date): number {
  if (!lastActive) return 0;
  return dayDiff(now, lastActive) <= 1 ? current : 0;
}
