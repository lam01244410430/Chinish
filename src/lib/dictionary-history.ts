"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { WordSummary } from "@/server/types";

type StoredLookup = { wordId?: string; hanzi: string; pinyin: string; lookedUpAt: string };
export type DictionaryHistoryItem = StoredLookup & { wordId: string };
export type DictionaryLookup = Pick<WordSummary, "id" | "simplified" | "pinyin">;

const STORAGE_KEY = "chinish.web.dictionary.history.v1";
const NATIVE_SELECTION_KEY = "chinish.web.dictionary.pendingLookup.v1";
const VISIT_KEY = "chinishDictionaryLookup";
const LIMIT = 24;
const EMPTY: readonly StoredLookup[] = [];
const STREAK_DAYS_KEY = "chinish.web.dictionary.streak-days.v1";
const STREAK_DAYS_LIMIT = 400;
const DAY_STRING = /^\d{4}-\d{2}-\d{2}$/;
const EMPTY_DAYS: readonly string[] = [];
const WORD_ID = /^[0-9a-f]{16}$/;
const HAN_LABEL = /^\p{Script=Han}+$/u;
const INVALID_UNICODE = /[\uD800-\uDFFF]/u;
const SELECTION_TTL = 15_000;

const listeners = new Set<() => void>();
let items = EMPTY;
let serialized: string | null | undefined;
let memoryOnly = false;
let pendingSelection: { id: string; at: number } | undefined;
let streakDays = EMPTY_DAYS;
let streakDaysSerialized: string | null | undefined;
let version = 0;

export function isHanLookupLabel(label: string) {
  return HAN_LABEL.test(label);
}

function validDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString() === value;
}

function readHistory(raw: string | null): readonly StoredLookup[] {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return EMPTY;
    const result: StoredLookup[] = [];
    const seen = new Set<string>();
    for (const item of data) {
      if (result.length === LIMIT) break;
      if (!item || (item.wordId !== undefined && (typeof item.wordId !== "string" || !WORD_ID.test(item.wordId)))
        || typeof item.hanzi !== "string" || !item.hanzi.trim() || INVALID_UNICODE.test(item.hanzi)
        || typeof item.pinyin !== "string" || INVALID_UNICODE.test(item.pinyin)
        || typeof item.lookedUpAt !== "string" || !validDate(item.lookedUpAt)) continue;
      const key = item.wordId ?? `legacy:${item.hanzi}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({ wordId: item.wordId, hanzi: item.hanzi, pinyin: item.pinyin, lookedUpAt: item.lookedUpAt });
    }
    return result;
  } catch {
    return EMPTY;
  }
}

function snapshot() {
  if (!memoryOnly) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw !== serialized) {
        serialized = raw;
        items = readHistory(raw);
      }
    } catch {
      memoryOnly = true;
    }
  }
  return items;
}

function notify() {
  version += 1;
  listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent) {
  if (event.key === STORAGE_KEY || event.key === STREAK_DAYS_KEY || event.key === null) notify();
}

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}

function persist(next: readonly StoredLookup[]) {
  items = next;
  if (!memoryOnly) {
    try {
      serialized = JSON.stringify(next);
      window.localStorage.setItem(STORAGE_KEY, serialized);
    } catch {
      memoryOnly = true;
    }
  }
  notify();
}

function remove(wordId: string) {
  const current = snapshot();
  const next = current.filter((item) => item.wordId !== wordId);
  if (next.length !== current.length) persist(next);
}

function validDayString(value: string) {
  if (!DAY_STRING.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

function normalizeStreakDays(values: readonly unknown[]): readonly string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (typeof value !== "string" || !validDayString(value) || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result.sort().slice(-STREAK_DAYS_LIMIT);
}

export function readStreakDays(raw: string | null): readonly string[] {
  if (!raw) return EMPTY_DAYS;
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return EMPTY_DAYS;
    return normalizeStreakDays(data);
  } catch {
    return EMPTY_DAYS;
  }
}

function snapshotStreakDays() {
  if (!memoryOnly) {
    try {
      const raw = window.localStorage.getItem(STREAK_DAYS_KEY);
      if (raw !== streakDaysSerialized) {
        streakDaysSerialized = raw;
        streakDays = readStreakDays(raw);
      }
    } catch {
      memoryOnly = true;
    }
  }
  return streakDays;
}

function persistStreakDays(next: readonly string[]) {
  streakDays = next;
  if (!memoryOnly) {
    try {
      streakDaysSerialized = JSON.stringify(next);
      window.localStorage.setItem(STREAK_DAYS_KEY, streakDaysSerialized);
    } catch {
      memoryOnly = true;
    }
  }
  notify();
}

function recordStreakDay(at: Date) {
  const day = at.toISOString().slice(0, 10);
  const current = snapshotStreakDays();
  if (current.includes(day)) return;
  persistStreakDays(normalizeStreakDays([...current, day]));
}

export function useStoredDictionaryLookups() {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY);
}

export function useDictionaryHistory() {
  const lookups = useStoredDictionaryLookups();
  const items = useMemo(() => lookups.filter((item): item is DictionaryHistoryItem => item.wordId !== undefined), [lookups]);
  return { items, remove };
}

function consumeNativeSelection(wordId: string, now: number) {
  try {
    const value = sessionStorage.getItem(NATIVE_SELECTION_KEY);
    if (!value) return false;
    sessionStorage.removeItem(NATIVE_SELECTION_KEY);
    const [id, at] = value.split(":");
    const elapsed = now - Number(at);
    return id === wordId && elapsed >= 0 && elapsed < SELECTION_TTL;
  } catch {
    return false;
  }
}

export function recordDictionaryLookup(word: DictionaryLookup, source: "selection" | "native" | "visit" = "visit") {
  if (!WORD_ID.test(word.id) || !word.simplified.trim()
    || INVALID_UNICODE.test(word.simplified) || INVALID_UNICODE.test(word.pinyin)) return;
  const now = Date.now();
  if (source === "visit") {
    if (history.state?.[VISIT_KEY] === word.id) return;
    history.replaceState({ ...history.state, [VISIT_KEY]: word.id }, "");
    const fromNative = consumeNativeSelection(word.id, now);
    const fromSelection = pendingSelection?.id === word.id && now - pendingSelection.at < SELECTION_TTL;
    pendingSelection = undefined;
    if (fromNative || fromSelection) return;
  } else if (source === "selection") {
    pendingSelection = decodeURIComponent(location.pathname) === `/dictionary/${word.simplified}` ? undefined : { id: word.id, at: now };
  } else {
    try {
      sessionStorage.setItem(NATIVE_SELECTION_KEY, `${word.id}:${now}`);
    } catch {
      // The local history write can still succeed when session storage is unavailable.
    }
  }
  const at = new Date(now);
  const next = { wordId: word.id, hanzi: word.simplified, pinyin: word.pinyin, lookedUpAt: at.toISOString() };
  persist([next, ...snapshot().filter((item) => item.wordId !== word.id)].slice(0, LIMIT));
  recordStreakDay(at);
}

const MILESTONES = [3, 7, 10, 30, 50, 100, 200, 300] as const;
export type DictionaryStreakTier = 0 | (typeof MILESTONES)[number];
const UTC_DAY_MS = 86_400_000;
const utcDay = (date: Date) => Math.floor(+date / UTC_DAY_MS);

export type DictionaryStreak = {
  tier: DictionaryStreakTier;
  litToday: boolean;
  count: number;
  previousCount: number;
  milestoneJustReached: boolean;
  nextMilestone: DictionaryStreakTier | null;
  remainingDays: number;
  hasHistory: boolean;
  week: { date: string; lit: boolean; isToday: boolean }[];
};

function historyDays(historyItems: readonly StoredLookup[], today: number): Set<number> {
  return new Set(historyItems.flatMap(({ lookedUpAt }) => {
    if (!validDate(lookedUpAt)) return [];
    const day = utcDay(new Date(lookedUpAt));
    return day <= today ? [day] : [];
  }));
}

function streakDayKeysToSet(dayKeys: readonly string[], today: number): Set<number> {
  const days = new Set<number>();
  for (const key of dayKeys) {
    if (!validDayString(key)) continue;
    const day = utcDay(new Date(`${key}T00:00:00Z`));
    if (day <= today) days.add(day);
  }
  return days;
}

function computeStreak(days: Set<number>, now: Date): DictionaryStreak {
  const today = utcDay(now);
  const litToday = days.has(today);
  const start = litToday ? today : today - 1;
  let count = 0;
  while (days.has(start - count)) count += 1;
  const tier = [...MILESTONES].reverse().find((milestone) => milestone <= count) ?? 0;
  const nextMilestone = MILESTONES.find((milestone) => milestone > count) ?? null;
  const monday = today - (now.getUTCDay() + 6) % 7;
  return {
    tier, litToday, count, previousCount: litToday ? count - 1 : count,
    milestoneJustReached: litToday && count > 0 && tier === count,
    nextMilestone, remainingDays: nextMilestone === null ? 0 : nextMilestone - count,
    hasHistory: days.size > 0,
    week: Array.from({ length: 7 }, (_, index) => {
      const day = monday + index;
      return { date: new Date(day * UTC_DAY_MS).toISOString().slice(0, 10), lit: days.has(day), isToday: day === today };
    }),
  };
}

export function deriveDictionaryStreak(
  historyItems: readonly StoredLookup[],
  now = new Date(),
  streakDayKeys?: readonly string[],
): DictionaryStreak {
  const today = utcDay(now);
  const keyDays = streakDayKeys === undefined ? undefined : streakDayKeysToSet(streakDayKeys, today);
  const days = keyDays !== undefined && keyDays.size > 0 ? keyDays : historyDays(historyItems, today);
  return computeStreak(days, now);
}

export function getDictionaryStreak(now = new Date()): DictionaryStreak {
  return deriveDictionaryStreak(snapshot(), now, snapshotStreakDays());
}

function emptyStreak(now = new Date()): DictionaryStreak {
  return deriveDictionaryStreak([], now);
}

// The streak snapshot for useSyncExternalStore. getSnapshot must return a
// stable reference while the store is unchanged, so the value is cached by
// store version + UTC day (the streak rolls over at UTC midnight).
let streakCache: { key: string; value: DictionaryStreak } | null = null;
function snapshotStreak(): DictionaryStreak {
  const key = `${version}:${utcDay(new Date())}`;
  if (streakCache === null || streakCache.key !== key) {
    streakCache = { key, value: getDictionaryStreak() };
  }
  return streakCache.value;
}

export function useDictionaryStreak(): DictionaryStreak {
  // The streak itself is the store snapshot: during hydration React uses
  // the server snapshot (the empty streak), so the first client render
  // matches the server HTML and the real streak arrives in the
  // post-hydration render. Reading localStorage directly during render
  // (the previous implementation) hydrated a different streak than the
  // server rendered — React error #418 — for any returning user with
  // local history.
  return useSyncExternalStore(subscribe, snapshotStreak, () => emptyStreak());
}
