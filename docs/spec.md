# Chinish MVP specification (Phase 0)

Status: **approved by owner**. Open decisions are in [blockers.md](blockers.md).

Chinish is a web app for Vietnamese speakers learning Chinese: a dictionary (HSK 3.0 levels 1–9)
plus a step-by-step learning path (HSK 1 and HSK 2 playable in the MVP).
UI languages: Simplified Chinese (`zh`), Vietnamese (`vi`), English (`en`).

## 1. Verified source facts (checked 2026-12-04)

| Source | Fact |
|---|---|
| `ivankra/hsk30` @ `4ff9e39`, `hsk30.csv` | 11,092 rows. Columns: `ID, Simplified, Traditional, Pinyin, POS, Level, WebNo, WebPinyin, OCR, Variants, CEDICT` |
| Per-level row counts | L1 500, L2 772, L3 973, L4 1,000, L5 1,071, L6 1,140, L7-9 5,636 (sum 11,092) |
| Levels 7–9 | One band `7-9`; the standard does not split it |
| Variants | 45 rows carry a `Variants` JSON list (e.g. `爸爸\|爸`) |
| CEDICT link | 30 rows have no CC-CEDICT key (L1 1, L2 5, L3 2, L4 2, L5 1, L6 3, L7-9 16) |
| Licence | Code MIT; data derived from MIT repos and the PRC Ministry of Education list |
| CC-CEDICT (MDBG export, 2026-12-02) | 125,500 entries, format `trad simp [pin1 yin1] /gloss/gloss/`, CC BY-SA 4.0 |
| Content of both sources | No Vietnamese meanings and no example sentences in either |
| Tatoeba example subset | 3,716 selected Mandarin sentences; CC BY 2.0 FR. Source exports, hashes and selection details are in `data/sources/tatoeba/SOURCE.md` |
| `你好` | Not an HSK 3.0 term; present in CC-CEDICT (`/hello; hi/`) |

## Third-party component

- [Fumadocs Block TOC](https://unpkg.com/fumadocs-ui@16.20.0/dist/components/toc/block.js) by Fuma is licensed under MIT (Copyright (c) 2023 Fuma).
- [Magic UI Scroll Progress](https://magicui.design/docs/components/scroll-progress) by Magic UI is licensed under MIT (Copyright (c) Magic UI); adapted to a vertical track. Uses [motion](https://motion.dev) (MIT).
- [React Bits GooeyNav](https://reactbits.dev/r/GooeyNav-TS-TW.json) by David Haz is licensed under MIT + Commons Clause. It may be used in apps, but the component itself must not be resold.

## 2. Screens

Every screen has loading, empty and error states. Light mode only.

| # | Route | Auth | Content |
|---|---|---|---|
| S1 | `/` | no | Landing: search box, short product pitch, sign-in link. Signed-in users are redirected to `/learn` |
| S2 | `/dictionary?q=` | no | Search box, result list (Hanzi, pinyin, first meaning, HSK badge), 20 per page. Empty state for no results |
| S3 | `/dictionary/[wordId]` | no | Hanzi (simplified + traditional), pinyin with tone marks, play-audio button (Web Speech), part of speech, meanings (en, vi), HSK level, examples (only if the source provides any), related words, "Save to review" button (sign-in required) |
| S4 | `/learn` | yes | Path: HSK 1 and HSK 2 units with lessons marked locked / unlocked / completed. HSK 3–6 and 7–9 shown as locked "coming soon" cards |
| S5 | `/learn/lesson/[lessonId]` | yes | Lesson player: progress bar, one exercise at a time, immediate feedback, final score screen with XP and pass/fail |
| S6 | `/review` | yes | FSRS queue: card front (Hanzi) → reveal → Again / Hard / Good / Easy. Empty state when nothing is due |
| S7 | `/dashboard` | yes | Streak, total XP, per-level progress %, reviews due, reviews done today |
| S8 | `/login`, `/signup` | no | Email auth (see blocker B6) |
| S9 | `/profile` | yes | Email, display name, UI language, sign out |
| S10 | `not-found`, `error` | no | 404 and error boundaries |

Global: header (logo, Dictionary, Learn, Review, language switch, account), footer with
CC-CEDICT and HSK source attribution.

## 3. Dictionary search

Input is classified, then matched and ranked:

1. Contains a Han character → match `simplified` or `traditional`: exact, then prefix, then contains.
2. Otherwise all of these in parallel:
   - Pinyin: query lowercased, tone marks/digits/spaces/apostrophes removed (`ü` → `v`), matched against `pinyin_plain` exact then prefix. If the query has tone digits or marks, `pinyin_numbered` must match too.
   - English: `tsvector` match on `meaning_en`, with `pg_trgm` similarity as fallback.
   - Vietnamese: `unaccent` + `pg_trgm` on `meaning_vi`, so `xin chao` finds `xin chào`.
3. Ranking: exact match, then HSK level ascending (non-HSK last), then shorter word, then id.

Related words on the detail page: other words sharing at least one character, HSK words first, max 12.

## 4. Learning path

- Content is generated, not authored: each HSK level's terms are taken in source `ID` order and
  cut into lessons of 10 words; lessons are grouped into units of 5.
  HSK 1: 500 terms → 50 lessons → 10 units. HSK 2: 772 terms → 77 lessons (the 2 leftover words join lesson 77) → 16 units (the last has 2 lessons).
- Affix example terms (`Variants[].Example`) are excluded from exercises.
- Unlock rule: a fresh user has only HSK 1 / Unit 1 / Lesson 1 unlocked. A lesson unlocks when the
  previous lesson in path order has a best score ≥ 80%. HSK 2 Lesson 1 follows the last HSK 1 lesson.
- A unit is complete when all its lessons are passed. A level's progress % = passed lessons / total lessons.
- Passed and failed lessons can be replayed; a repeat awards only the XP improvement over the best correct count already reached, so replaying cannot farm XP.
- HSK 3–9: no lessons exist; the path shows locked "coming soon" cards.

## 5. Lesson and exercises

A lesson has 10 exercises (allowed range 8–12), generated server-side per attempt from the lesson's
words. Lessons after the first add up to 2 review questions on words from earlier lessons, so an
attempt has at most 14 scored questions. Distractors come from the same HSK level. The answer key never leaves the server before submit.

| Type | Prompt | Answer |
|---|---|---|
| `mc_meaning` | Hanzi + pinyin | Choose the meaning (4 options, in the UI language; falls back to English) |
| `hanzi_to_pinyin` | Hanzi | Choose the pinyin (4 options) |
| `pinyin_to_hanzi` | Pinyin | Choose the Hanzi (4 options) |
| `listening` | Audio via Web Speech (`zh-CN`) | Choose the word (4 options). If the browser has no `zh-CN` voice, replaced by `pinyin_to_hanzi` |
| `matching` | 4 Hanzi and 4 meanings | Pair all four; correct only if all pairs are right |

Each lesson uses at least 3 different types. Feedback is shown after each answer.
Score = correct / total. Pass = score ≥ 0.80. XP = 10 × max(0, correct − previous best correct count).
Words answered wrong are added to the user's review queue.

## 6. Review (SRS)

- Algorithm: FSRS with default weights, `request_retention = 0.90`, `maximum_interval = 36500`, fuzz off (deterministic tests).
- Cards enter the queue from "Save to review" and from wrong lesson answers. One card per user per word.
- Ratings: Again (1), Hard (2), Good (3), Easy (4). Each rating writes a review log row.
- Queue = cards with `due <= now`, oldest first, 20 per session.
- Daily review count = review logs in the current UTC day.

## 7. Progress

- Streak: a UTC day counts when the user finishes ≥ 1 lesson attempt or ≥ 1 review. The streak
  breaks when a full UTC day is missed. Dates are displayed in Asia/Shanghai.
- Total XP, per-level progress %, reviews due, reviews done today.
- One user has exactly one progress record. No hearts, gems, leagues or payments.

## 8. API (Next.js route handlers, JSON)

| Method | Path | Auth | Returns |
|---|---|---|---|
| GET | `/api/search?q=&page=` | no | `{ items: WordSummary[], page, pageSize, total }` |
| GET | `/api/words/[id]` | no | `{ word: WordDetail, related: WordSummary[], saved: boolean }` |
| GET | `/api/path` | yes | `{ levels: [{ level, playable, progressPct, units: [{ id, title, status, lessons: [{ id, index, status, bestScore }] }] }] }` |
| POST | `/api/lessons/[id]/start` | yes | `{ attemptId, exercises: Exercise[] }` (no answers) |
| POST | `/api/lessons/[id]/answer` | yes | body `{ attemptId, exerciseIndex, answer }` → `{ correct, correctAnswer }` |
| POST | `/api/lessons/[id]/submit` | yes | body `{ attemptId }` → `{ score, passed, xpEarned, nextLessonUnlocked }` |
| GET | `/api/review/queue` | yes | `{ cards: ReviewCard[], dueCount }` |
| POST | `/api/review/cards` | yes | body `{ wordId }` → `{ cardId }` (idempotent) |
| POST | `/api/review/[cardId]/rate` | yes | body `{ rating: 1..4 }` → `{ due, state }` |
| GET | `/api/progress` | yes | `{ xp, streak, longestStreak, levels: [{ level, progressPct }], reviewsDue, reviewsToday }` |

Errors: `{ error: { code, message } }` with 400 / 401 / 403 (locked lesson) / 404. Input validated with zod.

## 9. Acceptance criteria

1. `pnpm install && pnpm test && pnpm build` green on CI from a clean checkout.
2. Searching `你好`, `nihao`, `hello`, `xin chào` returns 你好; an unknown word shows the empty state. (Depends on B1 and B2.)
3. A fresh user sees only Lesson 1 unlocked; < 80% keeps the next lesson locked; ≥ 80% unlocks it.
4. A card rated Again is due within 1 day; Easy is due later than Good (fixed-date tests).
5. The import log prints HSK term counts per level and they equal section 1; 20 random rows spot-checked against the sources; zero invented example sentences.
6. No Rust, no `rea`, no scraped Hanzii / Duolingo data (CI grep check).
7. Every page renders in light mode with no console errors in the Playwright smoke run (search → word → lesson → review).

## Additions after Phase 0 (owner request)

- **Vietnamese meanings**: imported from CVDICT (CC BY-SA 4.0). See `docs/import-log.md`.
- **Stroke order**: every word page shows a stroke-order animation and tracing practice per character. Data: `hanzi-writer-data` (Make Me a Hanzi, Arphic Public License), served by `GET /api/strokes/[char]`.
- **Lesson game**: study cards, retry round for missed questions, interleaved review words, combo, stars, daily goal of 100 XP. Rules and the research behind them: `docs/learning-methods.md`.
- **HSK mock exam**: `/exam`, generated practice papers for HSK 2.0 and 3.0 levels 1–6 on a test-room screen. Sources, structure and limits: `docs/hsk-exam-sources.md`.
- **Community contributions**: approved contributions always show the author's display name and avatar (a silhouette when no image is set). If no name is set, the display name is the masked email prefix (for example, `abc***`); the email, domain, and account ID are never exposed. The leaderboard setting controls leaderboard visibility only.
- **Hán-Việt readings**: word detail headers show an unambiguous Sino-Vietnamese reading computed server-side from traditional characters and pinyin. The bundled source is `ph0ngp/hanviet-pinyin-wordlist`, commit `b9923df92c8b55f013001390e37cddd35e986dc1`, MIT © 2024 Phong Phan. Its author compiled the data from `hvdic.thivien.net`, Thiều Chửu, Đặng Thế Kiệt and other sources; the repository author's MIT licence does not independently establish the underlying sources' rights. Star and exact-pinyin rows require a single reading; tone-less fallback rows are included only when every contributing row has one reading and they agree. Missing or ambiguous characters suppress the whole reading.
- **Hanzi decomposition trees**: character decomposition and radical data comes from `skishore/makemeahanzi` `dictionary.txt` at commit `bddc96d41bef78427ed0e034e9f7e31d71fd1b92`, derived from Unihan and CJKlib and licensed under LGPL-3.0. `scripts/build-hanzi-tree.ts` downloads that pinned file and generates `src/data/hanzi-tree.json`; the raw dictionary is not bundled. Unknown decompositions are omitted, radical data is retained for each included character, and recursive expansion is capped at three component levels.
- **Rare Hanzi font**: `Chinish Han Ext` is a glyph subset of Plangothic P1, release `V2.9.5795`, upstream commit `43ca26e348e62dd5de7fe68ad602ad1847948246`, licensed under SIL OFL-1.1. The modified font family name follows the OFL reserved-name requirements; see `data/sources/plangothic-OFL.txt`.
