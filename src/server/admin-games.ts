import { Rating, State } from "ts-fsrs";
import { db } from "./db";
import { EXERCISE_TYPES } from "./exercises";
import { utcDay } from "./streak";

export const FSRS_STATES = [State.New, State.Learning, State.Review, State.Relearning] as const;
const DAYS = 30;
const DAY_MS = 86_400_000;

export async function getGameStats(now = new Date()) {
  const today = utcDay(now).getTime();
  const start = new Date(today - (DAYS - 1) * DAY_MS);
  const end = new Date(today + DAY_MS);
  const [usage, states, reviews, days] = await Promise.all([
    db.$queryRaw<{ type: string; generated: number; answered: number; correct: number }[]>`
      SELECT e.value->>'type' AS type, COUNT(*)::int AS generated,
        COUNT(*) FILTER (WHERE jsonb_typeof(a.answers->(e.value->>'index')->'correct') = 'boolean')::int AS answered,
        COUNT(*) FILTER (WHERE a.answers->(e.value->>'index')->'correct' = 'true'::jsonb)::int AS correct
      FROM lesson_attempt a
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(a.exercises->'exercises') = 'array'
          THEN a.exercises->'exercises' ELSE '[]'::jsonb END
      ) AS e(value)
      GROUP BY e.value->>'type'`,
    db.reviewCard.groupBy({ by: ["state"], _count: true }),
    db.reviewLog.count(),
    db.$queryRaw<{ date: Date; reviews: number; eligible: number; recalled: number }[]>`
      SELECT date_trunc('day', reviewed_at) AS date, COUNT(*)::int AS reviews,
        COUNT(*) FILTER (WHERE state = ${State.Review})::int AS eligible,
        COUNT(*) FILTER (WHERE state = ${State.Review} AND rating >= ${Rating.Hard})::int AS recalled
      FROM review_log
      WHERE reviewed_at >= ${start} AND reviewed_at < ${end}
      GROUP BY 1`,
  ]);
  const byDay = new Map(days.map((day) => [day.date.toISOString(), day]));
  const activity = Array.from({ length: DAYS }, (_, index) => {
    const date = new Date(start.getTime() + index * DAY_MS).toISOString();
    const day = byDay.get(date);
    return {
      date, reviews: day?.reviews ?? 0, eligible: day?.eligible ?? 0,
      retention: day?.eligible ? day.recalled / day.eligible : null,
    };
  });
  const byType = new Map(usage.map((row) => [row.type, row]));
  const byState = new Map(states.map((row) => [row.state, row._count]));
  return {
    exercises: EXERCISE_TYPES.map((type) => {
      const { generated = 0, answered = 0, correct = 0 } = byType.get(type) ?? {};
      return { type, generated, answered, correct };
    }),
    cards: FSRS_STATES.map((state) => ({ state, count: byState.get(state) ?? 0 })),
    reviews, activity,
  };
}
