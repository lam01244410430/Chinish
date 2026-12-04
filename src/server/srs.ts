import { createEmptyCard, fsrs, generatorParameters, type Card, type Grade } from "ts-fsrs";

export const REQUEST_RETENTION = 0.9;
export const MAXIMUM_INTERVAL = 36500;

const scheduler = fsrs(
  generatorParameters({ request_retention: REQUEST_RETENTION, maximum_interval: MAXIMUM_INTERVAL, enable_fuzz: false }),
);

export type CardState = {
  due: Date;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: number;
  lastReview: Date | null;
};

export type Rating = 1 | 2 | 3 | 4;

export function newCard(now: Date): CardState {
  return fromFsrs(createEmptyCard(now));
}

function fromFsrs(c: Card): CardState {
  return {
    due: c.due,
    stability: c.stability,
    difficulty: c.difficulty,
    elapsedDays: c.elapsed_days,
    scheduledDays: c.scheduled_days,
    learningSteps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    lastReview: c.last_review ?? null,
  };
}

function toFsrs(c: CardState): Card {
  return {
    due: c.due,
    stability: c.stability,
    difficulty: c.difficulty,
    elapsed_days: c.elapsedDays,
    scheduled_days: c.scheduledDays,
    learning_steps: c.learningSteps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    last_review: c.lastReview ?? undefined,
  };
}

/** Applies a rating (1 Again, 2 Hard, 3 Good, 4 Easy) at `now` and returns the next card state. */
export function rate(card: CardState, rating: Rating, now: Date): CardState {
  return fromFsrs(scheduler.next(toFsrs(card), now, rating as Grade).card);
}
