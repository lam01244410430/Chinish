"use client";

import { useSyncExternalStore } from "react";
import type { WordSummary } from "@/server/types";

export type DictionaryHistoryItem = { wordId: string; hanzi: string; pinyin: string; lookedUpAt: string };
export type DictionaryLookup = Pick<WordSummary, "id" | "simplified" | "pinyin">;

const STORAGE_KEY = "chinish.web.dictionary.history.v1";
const NATIVE_SELECTION_KEY = "chinish.web.dictionary.pendingLookup.v1";
const VISIT_KEY = "chinishDictionaryLookup";
const LIMIT = 24;
const EMPTY: readonly DictionaryHistoryItem[] = [];
const WORD_ID = /^[0-9a-f]{16}$/;
const HAN_LABEL = /^\p{Script=Han}+$/u;
const INVALID_UNICODE = /[\uD800-\uDFFF]/u;
const SELECTION_TTL = 15_000;

const listeners = new Set<() => void>();
let items = EMPTY;
let serialized: string | null | undefined;
let memoryOnly = false;
let pendingSelection: { id: string; at: number } | undefined;

export function isHanLookupLabel(label: string) {
  return HAN_LABEL.test(label);
}

function validDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString() === value;
}

function readHistory(raw: string | null): readonly DictionaryHistoryItem[] {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return EMPTY;
    const result: DictionaryHistoryItem[] = [];
    const seen = new Set<string>();
    for (const item of data) {
      if (result.length === LIMIT) break;
      if (!item || typeof item.wordId !== "string" || !WORD_ID.test(item.wordId) || seen.has(item.wordId)
        || typeof item.hanzi !== "string" || !item.hanzi.trim() || INVALID_UNICODE.test(item.hanzi)
        || typeof item.pinyin !== "string" || INVALID_UNICODE.test(item.pinyin)
        || typeof item.lookedUpAt !== "string" || !validDate(item.lookedUpAt)) continue;
      seen.add(item.wordId);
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
  listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent) {
  if (event.key === STORAGE_KEY || event.key === null) notify();
}

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}

function persist(next: readonly DictionaryHistoryItem[]) {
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

export function useDictionaryHistory() {
  return { items: useSyncExternalStore(subscribe, snapshot, () => EMPTY), remove };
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
    pendingSelection = location.pathname === `/dictionary/${word.id}` ? undefined : { id: word.id, at: now };
  } else {
    try {
      sessionStorage.setItem(NATIVE_SELECTION_KEY, `${word.id}:${now}`);
    } catch {
      // The local history write can still succeed when session storage is unavailable.
    }
  }
  const next = { wordId: word.id, hanzi: word.simplified, pinyin: word.pinyin, lookedUpAt: new Date(now).toISOString() };
  persist([next, ...snapshot().filter((item) => item.wordId !== word.id)].slice(0, LIMIT));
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

export function deriveDictionaryStreak(historyItems: readonly DictionaryHistoryItem[], now = new Date()): DictionaryStreak {
  const today = utcDay(now);
  const days = new Set(historyItems.flatMap(({ lookedUpAt }) => {
    if (!validDate(lookedUpAt)) return [];
    const day = utcDay(new Date(lookedUpAt));
    return day <= today ? [day] : [];
  }));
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
