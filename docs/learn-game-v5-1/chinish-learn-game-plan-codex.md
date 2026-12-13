# Chinish Learn — Game-Progression Round: Plan

- **Date:** 2026-12-11 (Lam ordered 23:14 CST)
- **Base:** main `600a991` (PR #37 merged; PRs #35 header-height, #36 handwriting, #37 streak-animation live)
- **Scope:** `/learn` path only (HSK 1 → HSK 7–9) + the lesson player where it serves the game feel. Dictionary, exam rooms, review page are out of scope except where noted.
- **Status:** DRAFT — plan only, no code. Mockups before code (Lam's visual-round rule). **Design override for this round only:** Lam said "cho codex tự thiết kế" (2026-12-11 23:16) — Codex may do the visual design itself this time. This overrides the standing 2026-11-20 rule ("không dùng codex thiết kế nữa") for THIS round only; the standing rule returns afterwards.
- **How this plan was built:** read-only audit of `origin/main` (`600a991`) on Oregon — `src/app/learn/*`, `src/components/learn-path.tsx`, `src/components/lesson-player.tsx`, `src/server/path.ts`, `src/server/path-plan.ts`, `src/server/lessons.ts`, `src/server/exercises.ts`, `src/app/globals.css`, `scripts/build-path.ts`, plus the streak-animation reduced-motion precedent — **and** an independent Codex planning draft (Oregon, `/tmp/learn-game-plan-codex-draft.md`, run finished 2026-12-11 ~23:22, exit 0, no repo files changed). Where the Codex draft differs from this plan, the difference is flagged in place (§2.4, §3.2, §4.3, §6.1) for Lam to pick — not silently merged. **Correction from the Codex draft:** my first counts for HSK 3 / 7–9 were wrong (see §1.2 — the tail rule merges only 1–2-word tails); the corrected table below uses the Codex numbers, verified against `planLevel()` and the seeded path (127 lessons HSK 1–2).

## 0. What Lam asked for (verbatim intent, 2026-12-11 23:14)

> "Mở 1 đợt về phần learn: sửa lỗi và thêm background động (có nút tắt chuyển động dành cho máy yếu). Từ HSK 1 đến HSK 7–9 như là 1 trò chơi qua ải dần dần, độ khó như game hành động nên giao diện cũng càng ngày từ đồng lúa cỏ xanh từ nhà nhân vật cho đến một địa ngục."

Plus 23:16 follow-up: (a) Codex designs this round; (b) fix the "Luyện phát âm" (pronunciation practice) card display bug on the learn path — see §5.

So this round is three things: **(1) fix the pronunciation card bug, (2) game progression — worlds, difficulty ramp, level-up feel — from HSK 1 (home / green rice fields) to HSK 7–9 (hell), (3) animated backgrounds with a real motion-off toggle for weak machines.**

---

## 1. Current-state audit — how Learn works today

### 1.1 Route structure

| Piece | File | What it does |
|---|---|---|
| Path page | `src/app/learn/page.tsx` (45 lines) | Login-gated (`requireUserPage`). HSK tab bar (`/learn?level=N`), `max-w-xl` column, `gap-5`. Picks the level with an unlocked lesson, else level 1. Renders `<LearnPath>` or a locked "coming soon" card. |
| Lesson page | `src/app/learn/lesson/[lessonId]/page.tsx` (33 lines) | Login-gated. Renders `<LessonPlayer>`; supports exact-attempt resume via `?attempt=` (`getHomeLessonAttempt`, stale-attempt state included). |
| Path component | `src/components/learn-path.tsx` (109 lines) | Unit banners + the zig-zag "road" of lesson nodes + pronunciation card. See §1.3. |
| Lesson player | `src/components/lesson-player.tsx` (657 lines) | Intro (word-by-word with TTS + glyph highlight) → quiz → result. LocalStorage draft snapshot for resume (`chinish-lesson:{userId}:{lessonId}`). Combo counter, best combo, missed count, confetti on pass, synthesised SFX (`src/lib/sfx.ts`: correct/wrong/win/tap, WebAudio, no audio files). |
| Path server | `src/server/path.ts` (124 lines) | `LEVEL_BANDS` = HSK 1,2,3,4,5,6,7–9 (label "7-9"). `getPath()` builds levels → units → lessons with statuses. `getHomeContinueLearning()` (exact-attempt resume for the homepage Học ngay card). `getPracticeWord()` (first word of the first unlocked lesson). |
| Path planning | `src/server/path-plan.ts` (32 lines) | **Constants: `WORDS_PER_LESSON = 10`, `LESSONS_PER_UNIT = 5`, `PASS_SCORE = 0.8`, `XP_PER_CORRECT = 10`.** `planLevel()` cuts term ids into 10-word lessons (short tail < 8 words joins the last lesson, max 12); 5 lessons per unit. `lessonStatuses()` — strictly sequential: a lesson is `completed` (best ≥ 0.8), `unlocked` (previous passed), else `locked`. No skipping, no branching. |
| Lesson server | `src/server/lessons.ts` (211 lines) | `startLesson()` (locked → 403; interleaves `REVIEW_PER_LESSON = 2` words from earlier lessons), `answerExercise()`, `prepareLessonSubmission()` / `submitLesson()` (server re-grades the ledger; XP = correct × 10; failed words become FSRS review cards via `addCard(..., "lesson_fail")`; next lesson id returned on pass). |
| Exercises | `src/server/exercises.ts` | `generateExercises()`: choice cycle `["mc_meaning", "hanzi_to_pinyin", "pinyin_to_hanzi", "listening"]` (4-choice, 3 distractors from the same-level pool, seeded RNG), plus one 4-word `matching` exercise when 4 meaning-bearing words exist. Matching replaces one choice question. Exercise count per lesson ≈ 10 new words + 2 review words, i.e. ~11–13 questions. |
| Review / FSRS | `src/server/review.ts`, `src/components/review-session.tsx` (167 lines) | `ReviewCard` has FSRS `stability`/`difficulty`/`due`. Ratings 1 Again / 2 Hard / 3 Good / 4 Easy. Review is a separate route (`/review`), not embedded in the path. |
| Streak / XP | `src/server/progress.ts`, `recordActivity()` | XP accrues per correct answer; streak is dictionary-lookup-based (local, UTC-day dedupe), not lesson-based. |

### 1.2 How much path exists — the hard limit on "HSK 1 → 7–9"

`scripts/build-path.ts` builds the path **only for `PLAYABLE_LEVELS = [1, 2]`**. Levels 3–7 render the locked "coming soon" card (`page.tsx`: `level.playable` is false when a level has no lessons). HSK term counts (ivankra, authoritative): 1: 500, 2: 772, 3: 973, 4: 1,000, 5: 1,071, 6: 1,140, 7–9: 5,636. `planLevel()` cuts 10-word lessons; a short tail joins the last lesson **only when tail < 8 words and tail + 10 ≤ 12, i.e. a 1–2-word tail** — a 3–9-word tail stays a lesson of its own. (My first draft of this table said 97/563 — wrong; the Codex draft caught it and the rule above is the correct reading of `path-plan.ts:7-17`.) The full path would be:

| Level | Terms | Lessons | Units (5 lessons) | Last lesson | Status today |
|---|---|---|---|---|---|
| HSK 1 | 500 | 50 | 10 | 10 words | Playable |
| HSK 2 | 772 | 77 | 16 | 12 words (10+2 tail) | Playable |
| HSK 3 | 973 | 98 | 20 | 3 words | Coming soon — no content |
| HSK 4 | 1,000 | 100 | 20 | 10 words | Coming soon — no content |
| HSK 5 | 1,071 | 107 | 22 | 11 words (10+1 tail) | Coming soon — no content |
| HSK 6 | 1,140 | 114 | 23 | 10 words | Coming soon — no content |
| HSK 7–9 | 5,636 | 564 | 113 | 6 words | Coming soon — no content |
| **Total** | **11,092** | **1,110** | **224** | | **127 lessons / 26 units playable** |

Verified: `db:setup` on a test DB reports "Path built: 127 lessons, units per level [{level 2: 16}, {level 1: 10}]" — matches 50 + 77. Unbuilt content to add for the full game: **983 lessons** (98+100+107+114+564), not 981.

**Consequence: the "game through HSK 7–9" cannot be a presentation-only round.** Building path content for HSK 3–7–9 (running `build-path` for those levels, verifying the seeded lessons, and the migration/seed story for production) is a prerequisite data task — see §6. The 564-lesson HSK 7–9 stretch also needs a design decision: 113 units of the same 5-lesson road will feel endless; the world/theme system (§2) is what makes that stretch readable, but the plan must also consider grouping HSK 7–9 into sub-worlds (e.g. per 10 units) so the map stays navigable.

### 1.3 The path UI today (what the player sees)

- **HSK tabs:** pill row, active = brand red bg; non-playable levels at 60% opacity with no `%`.
- **Unit banner:** full-width rounded-2xl, white text; `bg-brand` (current), `bg-jade` (completed), `bg-slate-400` (locked). Shows "HSK {label}", "Chương {n}", "{done}/{total} bài".
- **The road:** `.learn-road` (`globals.css:134-177`) — a dashed vertical spine (`3px dashed var(--color-line)`) down the centre, lesson rows zig-zag with `SHIFTS = [0, 1, 0, -1, 0]` (72px offsets ≥640px, 24px below, straight <360px). Row min-height 118px.
- **Nodes:** 68px circles. Locked = slate + lock icon, shadow `#94a3b8`. Completed = jade + check + 0–3 gold stars (score ≥1 → 3 stars, ≥0.9 → 2, ≥0.8 → 1). Current = brand + star, `animate-bob` (1.6s infinite) + `animate-rise` on first unlock; a small **car** (`learn-car`, lucide `Car`) sits on the first unlocked node — the "character" that travels the road. **The car is the seed of the game character Lam's brief implies ("nhà nhân vật") — the plan keeps it and gives it a world to travel through.**
- **Existing decoration:** one sparse jade shrub (`.learn-shrub`, CSS-only half-circle, opacity 0.22) every 4th row, on the side away from the node. **Note:** the in-flight `fix/remove-web-background` branch deletes `.learn-shrub` and turns `.learn-node-wrap`'s paper background white (see §4.4 / §6 for the coexistence decision).
- **Pronunciation card:** after the first unlocked lesson, a white `.card` (`max-w-sm`) with the first word of that lesson: label "Luyện phát âm", pinyin in brand red, the hanzi via `SpeakButton` (`showText`, `allowSlow` — speaker = normal speed, car = slow speed), see §5 for the bug.
- **Existing motion:** `animate-bob` (node bob 1.6s), `animate-rise` (0.3s entrance), flame sway/burst/count-up on the homepage streak (reused Piece A timings), confetti `fall` 2.2s on lesson pass, `prefers-reduced-motion: reduce` global rule in `globals.css` (all animations → 0.01ms, 1 iteration). The streak flame component also probes `matchMedia("(prefers-reduced-motion: reduce)")` in JS (`streak-flame.tsx:39`).
- **No motion toggle exists anywhere today.** No user preference for motion is stored (User model has `showOnLeaderboard` only as a display pref; nothing for motion/audio). Any toggle is new surface + new persistence — see §4.3.
- **More mechanics the Codex draft verified (folded in):** daily XP goal is 100 (`src/server/progress.ts`); combo appears from 2 correct in a row, resets on a wrong answer, and **includes correction-round answers**; missed questions recur in a correction round until answered correctly (first answers still determine score/XP); study cards are skippable and can show stroke order/tracing (`hanzi-stroke.tsx`); review queue serves up to `QUEUE_SIZE = 20` due cards with FSRS `REQUEST_RETENTION = 0.9`, `MAXIMUM_INTERVAL = 36500`, fuzz disabled; the per-lesson review sample (2 old words) has **no per-user pass, due-date, or deduplication filter** — a word can repeat as "review" even if the user just failed it (that is a tuning note for §3.2, not a bug to fix silently).

### 1.4 What the progression model already gives the game (free)

- Strictly sequential unlock (pass ≥ 0.8 → next unlocks) = level-gating, exactly like a level-based action game. No change needed.
- 0–3 stars per lesson from best score = the "clear rank" (1/2/3 stars). No change needed; the game round only needs to *show* it better (e.g. star burst on 3-star, unit-complete banner).
- XP (10/correct) + combo/best-combo in the player = score/chase mechanics already tracked; combo is session-local (`useState`), best combo is not persisted server-side — flag in §3.
- Review interleaving (2 old words per lesson) + FSRS review cards on failure = the "grind / rematch" loop already exists.
- The car on the current node = the player avatar, already rendered. The road + zig-zag = the map.

### 1.5 What is NOT there (gaps the plan must close)

1. No path content for HSK 3–7–9 (§1.2).
2. No per-level identity: every level looks identical (same red unit banner, same road, same nodes). The world/theme system is entirely new.
3. No difficulty curve: every lesson is the same shape (10 new words, same 4 exercise types, same pass 0.8, no timer, no lives). Any ramp beyond cosmetics needs lesson-logic changes (§3).
4. No animated background anywhere on Learn (page bg is flat `--color-paper #f7f8fa`; the only scenery is the static shrub).
5. No motion preference/toggle (§4.3).
6. The pronunciation card bug (§5).

---

## 2. Worlds — one theme per HSK level

### 2.1 Principles (binding)

- **Chinish red `#d9363e` stays the functional accent** (active tab, current node, primary buttons, correct-answer states). World palettes change scenery/backgrounds/node *tints*, never the meaning of red = "you are here / do this". Jade `#12a37f` stays "completed"; gold `#f5b301` stays "stars".
- **Readability first:** lesson nodes, labels and the unit banner must keep ≥ 4.5:1 contrast against whatever sits behind them. Scenery lives *behind* the road (page background layer + roadside decorations), never under text. Every world ships with a light "paper" scrim behind the `max-w-xl` column if its background is darker than paper.
- **One world = one CSS class on the Learn page root** (e.g. `data-world="rice"` / `.world-rice`), driven by the *selected* level tab, not the user's progress — so a HSK 1 learner previewing HSK 7–9 (locked) sees the hell world as a teaser, and the theme visibly changes the moment the level tab changes. The unit banner tint and the road spine colour follow the world.
- **No new image assets in v1:** all scenery is CSS/SVG (inline shapes, gradients, keyframes) — same rule as the streak flame (no external asset). Illustrated backgrounds are a later decision for Lam (needs an asset source; do not hotlink).
- **The car stays the character.** It travels the road in every world; only its surroundings change. (A per-world mount/costume for the car is a nice-to-have, not v1.)

### 2.2 The seven worlds (Codex-designed this round — see §2.4)

| Level | World (working name) | Palette (scenery) | Scenery elements | Mood |
|---|---|---|---|---|
| HSK 1 | **Nhà & Đồng lúa** — home, green rice fields | Rice green `#7fb069`/`#a3c98a`, sky `#e8f4ff`, earth `#d9c29a` | Swaying rice stalks, drifting clouds, a small house at the road start, sun | Calm, safe, morning |
| HSK 2 | **Làng & Chợ** — village & market | Warm wood `#c98f5f`, lantern red (muted, not brand), leaf `#8aa86b` | Lanterns swaying, market awnings, birds crossing | Busy, friendly, noon |
| HSK 3 | **Rừng tre** — bamboo forest | Bamboo `#5b8c5a`, mist `#eef3ec`, stone `#9aa5a0` | Bamboo stalks swaying, falling leaves, mist drift | Quiet, focused, deeper |
| HSK 4 | **Núi & Mây** — mountains & clouds | Slate blue `#7d9bb5`, cloud white, pine `#4f7a5e` | Layered mountain ridges (parallax drift), clouds, pine silhouettes | High, thin air, effort |
| HSK 5 | **Sông & Thác** — river & waterfall | Deep teal `#2f7d7a`, foam white, rock `#6b7280` | Flowing river band, waterfall shimmer, splashes | Fast, strong current |
| HSK 6 | **Thành cổ & Đêm** — old city at night | Indigo `#3b3f6b`, lantern gold `#f5b301` (sparingly), roof tile `#4a4a6a` | Night sky, stars twinkling, lantern glow, tiled roofs | Dark, watchful, late |
| HSK 7–9 | **Địa ngục** — hell | Ember charcoal `#241a1a`, ember orange `#e06428`, flame gold, ash grey | Rising embers, flickering glow, cracked ground, ash drift | Final trial, heat, danger |

Progression logic: day → dusk → night → fire. Sky darkens level by level; the road spine changes from a dirt path (HSK 1–2) to stone (3–4) to a burning/ember edge (7–9). The unit banner keeps its status colours (brand/jade/slate) so "where am I in this unit" never gets lost in the theme.

**HSK 7–9 sub-worlds (decision for Lam, §6):** 564 lessons / 113 units is ~5× any other level. Options: (a) one hell world for the whole band, with the ember intensity rising per 25 units; (b) three sub-worlds (7 = outer hell, 8 = inner hell, 9 = throne) — needs a `level`-vs-`band` distinction in `LEVEL_BANDS`/`getPath` (today 7–9 is a single band, `level: 7`). Recommend (a) for v1, (b) as a follow-up — but Lam decides.

### 2.3 What changes per world (concrete, implementable)

1. **Page background layer** — a fixed, pointer-events-none layer behind the `max-w-xl` column: sky gradient + 2–3 scenery rows (CSS shapes/SVG) + the animated elements of §4. Scoped to `/learn` only (route-scoped class on the page root; dictionary/home/exam untouched).
2. **Road dressing** — spine colour + node ring tint per world; the shrub motif is replaced by a per-world roadside element (rice stalk / lantern / bamboo leaf / pine / splash / roof tile / ember) on the same "every 4th row, side away from node" rule that `.learn-shrub` uses today.
3. **Unit banner tint** — a thin world-coloured top strip or side accent on the banner; the banner's status fill (brand/jade/slate) does not change.
4. **Level-complete moment** — when a level hits 100%, the world "clears": a short celebration (confetti already exists; add a world-specific clear banner, e.g. "Đã chinh phục Đồng lúa!" + the next world's teaser card). New copy keys in `messages/{vi,en,zh}.json` (`learn.worldClear.*`, `learn.nextWorld.*`).
5. **Lesson player tint** — the player keeps the neutral paper background for readability; only a slim world-coloured top bar (and the result screen's accent) follows the world. The quiz itself must stay high-contrast.

### 2.4 Codex design input (landed 2026-12-11 ~23:22 — differences flagged for Lam)

The Codex draft (Oregon `/tmp/learn-game-plan-codex-draft.md`, also copied to the Muse VM as `/tmp/learn-game-plan-codex-draft.md`) proposes its own worlds. Agreement: HSK 1 home among rice fields; HSK 3 bamboo; HSK 4 mountain pass; HSK 7–9 hell (obsidian/iron/embers, iron gates, lava channels, final bridge to a citadel). **Differences Lam must pick:**

| Level | This plan (§2.2) | Codex draft |
|---|---|---|
| HSK 2 | Village & market (lanterns, awnings, birds) | **River market** (ferry dock, riverside market, stone bridge; drifting water highlight) |
| HSK 5 | River & waterfall (fast current) | **Walled city at dusk** (gatehouse, tiered roofs, night courtyard; lantern halo) |
| HSK 6 | Old city at night (stars, lantern glow, roofs) | **Ash caldera** (crater rim, obsidian causeway, gate below ground; drifting ash) |

Codex's HSK 5/6 are darker and more "late-game" than mine — arguably a better ramp (the city moves to dusk at 5, ash at 6, hell at 7–9), and its river moves to HSK 2. **Recommendation: adopt the Codex worlds for HSK 2/5/6** (better arc: home → river → bamboo → mountain → dusk city → ash → hell), keep §2.2's palettes as the starting point for mockups, and let Lam confirm from the mockups.

Two more Codex design positions, flagged (not adopted silently):
- **Illustrated backdrops:** Codex proposes one illustrated backdrop per world with art under `public/learn/worlds/` (≤120 KiB compressed per world, only the selected world's art fetched). My §2.1 says CSS/SVG only, no new image assets in v1. The gap is **who produces the art and in what form** — Codex cannot paint raster art; if "illustrated" means inline SVG scenery authored as code, the two positions converge. Lam decides: SVG-as-code (no binary assets) vs commissioned/generated raster art (needs a source + licence + a new asset pipeline). Do not assume raster art exists.
- **Static landmarks:** Codex proposes one static landmark at the entry, midpoint and final unit of each band, with a saved pass across those boundaries advancing the journey — and the lesson player gets only a static world name + small header motif (no moving scenery during lessons). Adopted: this is stricter and better than §2.3.5 (which allowed a world top bar in the player). The lesson itself stays still.

---

## 3. Difficulty ramp — like an action game

Design rule: **the ramp must be visible to the player** (a "difficulty" indicator per level, and each new mechanic introduced with a one-line explanation the first time it appears), and **every ramp step must be measurable** (pass rate per level from `lesson_attempt`/`lesson_progress` — if a step tanks pass rates below ~0.6, it gets tuned, not defended).

### 3.1 What the system already supports (presentation-only ramp — v1)

These need no lesson-logic change; they are UI/labels on top of existing mechanics:

| Level | Ramp element (presentation) | Why it reads as harder |
|---|---|---|
| HSK 1 | Baseline: 10 words/lesson, 2 review words, 4 exercise types, pass 0.8. "Tutorial" tone: intro phase shows every word with audio + highlight. | — |
| HSK 2 | Review pressure visible: the 2 review words are labelled "Ôn lại" in the quiz; streak of consecutive correct answers shown as a combo meter (combo already tracked in the player). | Memory load is named |
| HSK 3 | Matching exercise promoted: it already exists, but only when 4 meaning-bearing words exist — surface it as the level's "boss" question (last question, bigger card). | A harder question type, framed as a boss |
| HSK 4 | Longer lessons feel: same 10 words, but the intro phase becomes skippable/faster (a "Bỏ qua giới thiệu" that already exists? — verify; if not, it's a small player change). | Pace |
| HSK 5 | Listening weight: listening questions already cycle in — show a "Nghe" badge on the lesson node when the lesson contains listening items. | Listening is the hardest input mode |
| HSK 6 | "Elite" lessons: every 5th lesson (unit final) gets a distinct node style (gold ring) and a "Ải cuối chương" label. Pure CSS + index math. | Milestone pressure |
| HSK 7–9 | Hell mode framing: darker world (§2), "Địa ngục" banner copy, and the unit banner shows a flame count (units cleared in this band). | Atmosphere + scale |

### 3.2 What needs new lesson logic (v2 — needs Lam's explicit approval, not in v1)

Flagged, not designed in detail here; each needs its own spec + acceptance data:

1. **Per-level pass threshold:** raise `PASS_SCORE` per level (e.g. 0.8 → 0.85 at HSK 5+, 0.9 at 7–9) — one constant becomes a per-level table in `path-plan.ts`; breaks the "one pass score" assumption in `lessonStatuses()` and the star mapping. **Risk:** retroactively re-locks lessons a user already passed at 0.8. Needs a migration/grandfather rule.
2. **Timed questions:** a per-question timer (e.g. 15s at HSK 5+, 10s at 7–9) — new player state + timeout-as-wrong handling in `answerExercise`; accessibility + slow-device concerns are real. **Not recommended before the motion toggle ships.**
3. **Lives / hearts:** 3 misses = lesson failed early — new attempt semantics; conflicts with the current "answer everything, score at end" model. **Biggest change; needs a separate design.**
4. **More new words per lesson at high levels** (10 → 12) — one constant, but changes `planLevel` output and therefore every downstream lesson id/seed; only safe before HSK 3–7 content is built, or as a new `WORDS_PER_LESSON_BY_LEVEL` table applied to not-yet-built levels.
5. **Persisted best combo / "rank" per lesson** (S/A/B from score + combo) — new column(s) on `lesson_progress` + migration; the 0–3 star display already exists, so this is additive.

**Recommendation: v1 ships §3.1 only. §3.2 items are listed for Lam to approve/reject individually; none is assumed.**

**Codex's concrete v2 profile (a usable starting spec if Lam approves the profile approach):** per-band listening targets — HSK 1–2 current cycle, HSK 3–4 three listening questions, HSK 5–6 four, HSK 7–9 five — with review caps 2/2/2/3/3/4/4 and cross-unit recall in closing lessons; each route chapter ends with a cumulative lesson from existing question types, and the 7–9 citadel finale draws from several completed chapters. Keep `PASS_SCORE = 0.8`, 0.90/1.00 extra stars, corrections and `XP_PER_CORRECT = 10`; cap scored questions at 16 per lesson (up to 4 reviews + a 12-word lesson); confirm with Lam before allowing higher XP per attempt. Apply profiles in `lessons.ts`/`exercises.ts` for new attempts only, with deduplicated review words from earlier *passed* lessons and the existing clash checks kept. **Hard constraint from the Codex draft: the offline Android build transpiles `src/server/exercises.ts` (`scripts/build-offline.ts:128-131`, `mobile/www/games.js:3`) — keep the generator's defaults and call shape; put web-only profile selection in `startLesson`, never in the shared generator.**

### 3.3 Boss / milestone moments (v1, presentation)

- **Unit final = mini-boss:** every 5th lesson (unit final) gets the gold-ring node + "Trùm chương" label (copy key `learn.unitBoss`).
- **Level final = boss:** the last lesson of a level gets a distinct node (flame icon for HSK 7–9) + a level-clear screen reusing the existing result screen + confetti.
- **First-time mechanic callouts:** one-line coach marks the first time matching / listening / review words appear in a level (dismissible, stored in localStorage — no new DB field).

---

## 4. Animated backgrounds + motion-off toggle

### 4.1 What animates per world (CSS only, v1)

All animation is CSS keyframes on transform/opacity only (compositor-friendly; no layout thrash, no canvas in v1). Each world gets **one ambient motion + one accent motion**, nothing more — restraint is the performance budget.

| World | Ambient (slow, large) | Accent (small, local) |
|---|---|---|
| HSK 1 rice fields | Clouds drifting across (60–90s linear, `translateX`) | Rice stalks swaying (2–3s ease-in-out, `rotate` ±2°) |
| HSK 2 village | Lanterns swaying gently (3s) | Birds crossing occasionally (a single 20s loop, fades in/out) |
| HSK 3 bamboo | Mist drifting (40s) | Leaves falling (8–12s `translateY` + `rotate`, 3–4 leaves max) |
| HSK 4 mountains | Cloud layers parallax drift (2 speeds) | Pine silhouettes static; a slow sun/moon arc |
| HSK 5 river | River band flowing (background-position or translate, 12s) | Splash dots rising/fading near the waterfall |
| HSK 6 old city | Stars twinkling (opacity, staggered 2–4s) | Lantern glow pulsing (3s) |
| HSK 7–9 hell | Ember glow pulsing (4s, low amplitude) | Embers rising (6–10s `translateY` + fade, ≤8 particles, small) |

**Element counts are budgets, not suggestions:** ≤ 8 animated particles per viewport, ≤ 3 concurrent keyframe animations on any element, all `transform`/`opacity` only. No `background-position` animation on large layers (paint cost); prefer translated strips. No animation inside the quiz card itself (it must stay still for focus).

**Canvas only if:** Lam asks for something CSS cannot do (e.g. a flowing river with real waves, or ember physics). The plan does not assume canvas; if it is proposed, it needs a separate performance note (offscreen canvas, `devicePixelRatio` cap at 1.5, pause when tab hidden via `visibilitychange`, and the same toggle must stop the rAF loop).

### 4.2 Performance budget (weak devices — the reason for the toggle)

- **Target:** 60fps on a mid-range Android phone; **floor:** no dropped frames visible on the lesson page, and the background must never block input (all scenery `pointer-events: none`, `position: fixed`, `z-index: 0`, content at `z-index: 1`).
- **Measurement:** before/after on the same 390px test used for the other rounds — Playwright + `requestAnimationFrame` frame-time sampling on `/learn` for 10s per world; budget: p95 frame time ≤ 20ms on the Oregon test box (relative; absolute numbers come from a real phone if Lam tests it), and `prefers-reduced-motion` respected. **Codex measurement targets (adopted):** p95 scroll frame interval ≤ 33ms and ≤ 10% above the same page with motion OFF, no animation-attributed main-thread task over 50ms and no recurring layout/paint in a 20s idle trace; repeat at 4× CPU slowdown and on a low-end Android phone if available; compare both pilot worlds at 390px, and simplify the moving layer (or ship that world still) if either misses budget.
- **Automatic degradation (proposed, needs Lam's call):** if `navigator.hardwareConcurrency <= 4` or `deviceMemory <= 4`, default the toggle to OFF on first visit (still user-overridable). This is a heuristic, stated as such — it must not silently re-enable itself.
- **Battery:** animations pause when the tab is hidden (`document.visibilitychange` → add a `paused` class; resume on visible). Cheap, and it also stops the work when the user switches apps.

### 4.3 The motion-off toggle (must actually stop animation)

**Where it lives:** a small switch in the Learn page header row (next to the HSK tabs — visible where the animation is), plus the same setting in the profile/settings area if one exists by implementation time (check then; do not invent a settings page for this). Label copy: "Chuyển động nền" with states Bật/Tắt; icon: a simple motion/play-pause mark (lucide, no emoji).

**Behaviour (binding):**
- OFF means the animation **stops**: the scenery layer gets a `motion-off` class that sets `animation: none !important` on all world animations AND removes/hides the animated particles (not just `opacity: 0` — the elements must not animate). If a canvas/rAF loop ever exists, OFF cancels the loop. A static frame of each world remains (the world is still recognisable with motion off).
- The toggle is **instant** (no reload) and **persisted**.
- **Persistence:** two layers — (1) `localStorage` key `chinish-motion` (`"on" | "off"`) for guests and as the immediate source of truth; (2) for logged-in users, a `User` preference (new nullable field, e.g. `motionEnabled Boolean @default(true)` + migration) so the choice follows the account across devices. On login, the server value wins if set; the local value is the fallback. (If the migration is judged too heavy for v1, ship localStorage-only and record the account-level follow-up — Lam decides; do not silently drop the account layer.)
- **Codex difference (flagged):** the Codex draft proposes **localStorage-only** (`chinish-learn-motion`, per browser/device, account sync explicitly out of scope) and rendering the still frame until the saved choice is read, with OS reduced-motion winning over a stored ON. This plan recommends the account layer as well, because a toggle that forgets itself on another device reads as a bug. Lam decides; the cost of the account layer is one nullable field + migration + a read in the Learn page server component.
- **Default:** ON, **unless** `prefers-reduced-motion: reduce` is set (then default OFF and the toggle shows OFF — the user's OS choice wins on first visit) or the weak-device heuristic (§4.2) applies. The toggle always lets the user override the default.
- **Respect for `prefers-reduced-motion`:** the existing global rule in `globals.css` (animations → 0.01ms) stays as the safety net; the Learn world layer additionally checks `matchMedia("(prefers-reduced-motion: reduce)")` in JS (precedent: `streak-flame.tsx:39`) so the toggle initialises correctly and the static frame is shown.
- **Scope:** the toggle controls Learn world backgrounds. It does NOT turn off functional motion elsewhere (button press states, the flame sway, confetti on pass) — those are covered by the OS reduced-motion rule. Say this in the UI copy so the toggle's promise is honest.

**Acceptance checks:** (1) toggle OFF → computed `animation-name: none` on every `.world-*` animated element, and no `requestAnimationFrame` loop running (if any); (2) reload → still OFF; (3) login on another device → still OFF (account layer); (4) `prefers-reduced-motion` → initial OFF; (5) toggle ON again → animation resumes from a static frame without layout shift.

### 4.4 Coexistence with the remove-background decision (binding conflict, needs Lam's call)

**The conflict:** the in-flight `fix/remove-web-background` branch (Lam approved merge 2026-12-11 22:21, "bỏ nốt nền phòng thi") strips decorative backgrounds from the whole web version — body paper → white, banner/learn-card backgrounds removed, `.learn-shrub` deleted, `.learn-node-wrap` paper → white. Its stated rule is "web becomes plain; background stays only in the APK".

**The animated Learn backgrounds are an explicit exception to that rule, and the exception must be named by Lam — it cannot be smuggled in.** Proposed framing for Lam's decision:

- **Option A (recommended): route-scoped exception.** The remove-bg rule stands for dictionary/home/exam (plain white). `/learn` alone gets world backgrounds, because Learn is the game surface Lam just ordered to have animated backgrounds. The exception is implemented as a route-scoped class (`.learn-world` on the Learn page root) so the plain-white rule is untouched everywhere else, and the motion toggle (§4.3) is the escape hatch for anyone who wants plain.
- **Option B: Learn stays plain too.** Worlds become node/banner tints + roadside elements only, no page background animation. The "animated background" becomes animated roadside scenery (still motion, but no full-page layer). Cheaper and consistent with remove-bg, but it is not what Lam described ("thêm background động").
- **Option C: defer.** Ship the worlds as tints only now; revisit full animated backgrounds after the remove-bg merge settles.

**Also:** `.learn-shrub` is deleted by remove-bg — the per-world roadside element (§2.3.2) *replaces* it on the same placement rule, so there is no double work: the game round re-introduces roadside scenery as a world-aware element, not as the old static shrub. If Option B/C wins, the roadside element is the only scenery.

**Merge order matters:** remove-bg is being rebased onto main `600a991` right now (worktree `/home/ubuntu/chinish-remove-web-bg`). The Learn round must branch from the post-remove-bg main, and its first rebase check is: does `.learn-node-wrap` still have a background for the nodes to sit on, and does the world layer sit *behind* it? If remove-bg lands first, the Learn plan's background layer is built on white, not paper — the world palettes in §2.2 assume a white base. Record this as a sequencing constraint in §6.

---

## 5. Pronunciation card display bug — "Luyện phát âm" (fix item in this round)

**Reproduced and confirmed** on main-equivalent code (streak worktree `c3b1615`, learn files byte-identical to main `600a991` — verified empty diff), isolated test DB `chinish_learn_bug`, dev server :3137, probe user with HSK 1 Bài 1 completed so Bài 2 is first-unlocked and the card shows its first word — the same 半年 `bàn nián` as Lam's screenshot. Playwright at 1920 and 390.

### 5.1 What the card is

- **Location:** `src/components/learn-path.tsx` — rendered after the first unlocked lesson only, inside `<ol className="learn-road">` as a plain `<li className="flex justify-center px-3 py-2">` (not a `.learn-row`, so no 118px min-height, no zig-zag shift).
- **Markup (learn-path.tsx, practice block):** outer `<div className="card flex w-full max-w-sm flex-wrap items-center justify-center gap-3 p-3">`; left group `<div className="flex flex-col items-center">` with label `<span className="text-xs font-semibold text-muted">{t("practice")}</span>` ("Luyện phát âm") and pinyin `<span className="text-lg font-semibold text-brand">{practiceWord.pinyinMarks}</span>`; right group `<SpeakButton text={practiceWord.simplified} allowSlow showText />`.
- **`SpeakButton` (`src/components/speak-button.tsx`):** `showText` renders the hanzi in `<span className="hanzi">` (glyph-by-glyph, `speech-glyph` highlight on playback) with **no font-size class — inherits 16px**; `allowSlow` renders two round buttons (`h-11 min-w-11 rounded-full bg-brand-soft text-brand`): speaker = normal speed, **car = slow speed** (lucide `Car`). So the card shows two car icons near each other: the path's `learn-car` on the first-unlocked node, and the slow-playback car inside the card.
- **Card style:** `.card` (`globals.css:186`) = `rounded-2xl border border-line bg-white` — opaque white, so the road spine *should* be hidden behind it.
- **Road spine:** `.learn-road::before` (`globals.css:138-141`) — `position: absolute; top: 12px; bottom: 12px; left: 50%; border-left: 3px dashed var(--color-line)` — it spans the whole `<ol>`, including behind the practice card's `<li>`.
- **Data:** `getPracticeWord()` (`src/server/path.ts`) returns the first word of the first unlocked lesson (by `position`, then `hskTermId`). In Lam's screenshot and in the repro: 半年, `bàn nián`, first word of HSK 1 · Chương 1 · Bài 2 (Bài 1 completed, 3 stars; Bài 2 is first-unlocked, "Bắt đầu").

### 5.2 What Lam reported (2026-12-11 23:14, screenshot `image-a0788ed0.png`)

The card has a display bug "ngay trên nền" — right on/against the background. From the screenshot, the card reads: small grey "Luyện phát âm" label, red "bàn nián" pinyin, dark "半年", speaker button, car button — sitting centred on the dashed path, with the dashed spine visible above and below the card.

### 5.3 Reproduction results — verdict per hypothesis

Measured (1920 and 390, identical at both widths unless noted). Full data: [measurements.json](sandbox:/workspace/chinish-learn-pronunciation-shots/measurements.json). Screenshots: [learn-1920.png](sandbox:/workspace/chinish-learn-pronunciation-shots/learn-1920.png), [learn-390.png](sandbox:/workspace/chinish-learn-pronunciation-shots/learn-390.png), [practice-card-1920.png](sandbox:/workspace/chinish-learn-pronunciation-shots/practice-card-1920.png), [practice-card-390.png](sandbox:/workspace/chinish-learn-pronunciation-shots/practice-card-390.png).

1. **H1 — CONFIRMED: pinyin dominates the hanzi.** Pinyin span: **18px** semibold brand-red `rgb(217,54,62)`; hanzi span: **16px** weight 400 ink `rgb(29,36,51)`. The pronunciation target (the characters) is smaller and quieter than its own pinyin. For a pronunciation card the hierarchy is backwards.
2. **H2 — CONFIRMED, and it is the main bug: the dashed spine draws straight through the card.** `document.elementFromPoint` at the card's exact centre returns **`OL.learn-road`**, not the card — the topmost painted thing at the card's middle is the road's `::before` spine. Root cause: the spine is `position: absolute`, the card is non-positioned; in the same stacking context a positioned element paints **above** a non-positioned element's background, so the card's opaque white background does *not* mask the spine. The card is centred exactly on the spine (card centre x = spine x at both widths: 960/960 at 1920, 195/195 at 390 — `spineXDiff: 0`), so a 3px dashed line cuts vertically through the card's middle, between the pinyin group and the hanzi/buttons. Visible in the close-up as a faint dashed segment at the card's top edge and through its centre gap. This is exactly Lam's "ngay trên nền": the card does not sit *on* the background, the background's road line runs *through* it. (Compare: `.learn-node-wrap` avoids this only because the node circle itself is a painted element covering the spine; the practice card has no such cover.)
3. **H3 — NOT a layout bug, minor confusion only.** Both car icons render correctly (path car on the Bài 2 node; slow-playback car in the card, aria-label "Nghe chậm 0.5x"). They are distinct controls in distinct places; no overlap measured. Whether the duplicated car *meaning* confuses users is a design question for Lam, not a display defect — do not swap the icon without his call.
4. **H4 — NOT confirmed: no wrap/overflow at 390.** Card 334×70 at 390 (vs 384×70 at 1920), one row, no horizontal overflow (`scrollWidth 390 = innerWidth 390`), buttons stay 44×44. The layout holds.
5. **H5 — CONFIRMED as the framing of H2.** The card `<li>` is not a road row and has no node, so nothing anchors it to the path — and because the spine passes through it, the card reads as floating *on* the dashed line rather than sitting on the road.

### 5.4 Proposed fix (implementation round, not this plan)

- **Fix H2 (the bug):** mask the spine behind the card — the minimal correct fix is to give the practice card's `<li>` (or the card itself) `position: relative` + an opaque background so it establishes its own paint layer above the absolute spine (the same principle that keeps node backgrounds masking the spine), OR split the road spine so it stops at the card. Do not add a bare `z-index` without the positioning context. Verify with the same probe: `elementFromPoint` at the card centre must return the card, and no dashed segment may be visible inside the card box at 1920 or 390.
- **Fix H1 (hierarchy):** hanzi leads — give the hanzi span an explicit size (`text-2xl` semibold ink) and demote the pinyin (`text-sm`, muted or brand-soft, placed *under* the hanzi, not beside it); label stays `text-xs muted`. (This changes the card's internal layout — re-measure the card height and the 390 single-row behaviour after the change.)
- **Fix H5 (anchoring, optional):** a small node/dot on the spine at the card's centre line, or move the card out of the `<ol>` into its own section between units (changes DOM order — check the e2e selectors first). Only if Lam wants it; the H2 mask alone fixes the reported bug.
- **Fix H3:** only if Lam agrees — replace the slow-playback car icon in this card with a distinct mark; keep the speaker icon.
- **Before/after expectations:** 1920 + 390 screenshots of `/learn` with Bài 1 completed (practice card visible): hanzi largest, pinyin secondary under it, no dashed segment visible inside the card, no overlap at 390. Focused e2e: assert the card's hanzi font-size > pinyin font-size; assert `elementFromPoint` at the card centre is inside the card; assert the card's computed background is opaque.

---

## 6. Sequencing, risks, decisions for Lam

### 6.1 Ship order (proposed)

| Step | What | Depends on | Presentation or logic? |
|---|---|---|---|
| 0 | **Fix the pronunciation card (§5)** — first, alone, small PR | Repro evidence (§5.5) | Presentation (CSS/markup; icon swap only if Lam agrees) |
| 1 | **Worlds as tints (no animation yet)** — per-level page class, road dressing, unit-banner strip, world copy keys; HSK 1–2 only (content exists) | Mockups approved; post-remove-bg main | Presentation |
| 2 | **Animated backgrounds + motion toggle (§4)** — one ambient + one accent per world, toggle in Learn header, localStorage + account persistence, reduced-motion default | Step 1; Lam's Option A/B/C call (§4.4) | Presentation + one migration (account pref) |
| 3 | **Difficulty ramp v1 (§3.1)** — boss labels, review-word labels, combo meter, elite/unit-final nodes, first-time callouts | Step 1 (worlds) | Presentation |
| 4 | **Path content for HSK 3–7–9** — extend `build-path` (`PLAYABLE_LEVELS`), seed + verify (counts in §1.2), production seed story | Lam's go-ahead (large data change; **983 new lessons**); worlds from step 1 make the new levels visible | Data |
| 4a | **Bounded path view for HSK 7–9** (Codex proposal, adopted) — 564 lessons / 113 units cannot render as one road; five-unit chapters, max 25 nodes per view, default window at the current unlocked lesson, with accessible links to earlier/later windows and completed lessons | Step 4; measure `getPath` + `startLesson` queries on full data and the 25-node rendering budget | Presentation + server |
| 5 | **Difficulty ramp v2 (§3.2)** — per-level pass score / timer / lives / persisted combo, one item at a time | Lam approves each item individually; data on pass rates from steps 1–4 | Logic + migrations |
| 6 | **HSK 7–9 sub-worlds** (if Lam picks option (b) in §2.2) | Step 4 | Presentation + `LEVEL_BANDS` change |

### 6.2 Risks

- **Phone performance:** the animated layer is the biggest risk on low-end Android (Lam's own phone profile is unverified). Mitigation: CSS transform/opacity only, ≤8 particles, the toggle, the weak-device default, and frame-time measurement before merge. If the toggle is the only mitigation and it defaults ON, weak phones suffer first — the default matters more than the toggle's existence.
- **Readability vs beauty:** dark worlds (HSK 6 night, 7–9 hell) fight the white-card design. Mitigation: the scrim rule (§2.1) + contrast checks per world in the gates (automated: computed contrast of node labels vs background, per world).
- **Remove-bg collision (§4.4):** if the Learn round branches before remove-bg merges, it builds on paper backgrounds that will be deleted; if after, it builds on white. Either way the first rebase check is the background layer. The plan's sequencing (step 0–1 after remove-bg lands) avoids the worst of it.
- **HSK 7–9 content scale:** 564 lessons is a data task, not a design task — seeding it wrong (wrong term order, duplicate words) corrupts the path. `build-path` is idempotent with deterministic ids; the gate is a count + spot-check audit per level (lesson/word counts vs §1.2 table), not a visual check. **Codex warning (adopted): `build-path` deletes rows outside the build and rewrites `pathOrder` via a temporary negative-numbering pass, and lesson deletes cascade into attempts and progress (`schema.prisma:281–333`).** A rollout must therefore be an idempotent *append* that preserves shipped lesson ids, word memberships, order, and open attempts across rollout and rollback — never a rebuild. Rollback = close the band to new starts while preserving authorised resume/submission for open attempts. The current `playable` check relies on row presence, so deleting content would risk learner history; band release state must be separate from seeded rows. Verify on a staging copy with existing progress before touching production.
- **Pass-rate regression from ramp v2:** any logic change that makes lessons harder can strand users mid-path (a lesson passed at 0.8 re-locking). Grandfather rule is mandatory before any threshold change.
- **Scope creep:** "game" invites quests, avatars, shops, leaderboards. This round is worlds + ramp + motion only. Anything else is a new request.

### 6.3 Decisions needed from Lam (before code)

1. **Mockups first?** (Standing rule says yes.) Codex designs the worlds this round — Lam reviews the world mockups (HSK 1 rice + HSK 7–9 hell at minimum, 1920 + 390) before any code. Confirm the mockup set: all 7 worlds, or 2 anchor worlds + the rest as palettes?
1a. **Which worlds for HSK 2/5/6?** (§2.4) This plan's village & market / river & waterfall / old city at night, or the Codex draft's river market / walled city at dusk / ash caldera? (Recommendation: Codex's — better arc.)
1b. **Art form:** SVG scenery authored as code (no binary assets) vs illustrated raster art under `public/learn/worlds/` (Codex's proposal — needs a producer, a licence/source, and a new asset pipeline; ≤120 KiB per world)?
2. **Remove-bg exception (§4.4):** Option A (route-scoped exception for Learn), B (tints only), or C (defer)? This decides whether step 2 exists as designed.
3. **HSK 7–9 sub-worlds (§2.2):** one hell world with rising intensity, or three sub-worlds (7/8/9)?
4. **Difficulty v2:** approve/reject each §3.2 item, or defer all to after steps 1–4 ship and pass-rate data exists? (Recommended: defer.)
5. **Motion toggle persistence:** localStorage-only for v1 (Codex's proposal), or include the account-level migration in v1? (Recommended: include it — a toggle that forgets itself on another device is a bug report waiting to happen.)
6. **Weak-device default (§4.2):** auto-OFF on low-end devices, or always default ON and let the user toggle? (Recommended: auto-OFF by heuristic, user-overridable.)
7. **Pronunciation card (§5):** confirm the bug from the repro (which hypothesis), and approve the icon question (keep the slow-playback car or change it).
8. **Path content HSK 3–7–9 (step 4):** go-ahead to build + seed 983 lessons, and when (with step 1, or after steps 1–3 prove out on HSK 1–2)?

### 6.4 Gates for the implementation round (per step, on the test DB, never prod)

- Typecheck, lint (only pre-existing `<img>` warnings), unit, build.
- Focused e2e: Learn path spec (world class per level, toggle on/off + persistence, reduced-motion initial state, pronunciation card hierarchy assertions).
- Full e2e on an isolated test DB.
- Playwright 1920 / 1440 / 390, guest + member: per-world screenshots, frame-time sampling per world (§4.2), contrast spot-checks per world.
- No PR/merge until Lam approves the mockups (step 1) and the screenshots + measurements (steps 2–3). Branch from post-remove-bg main; rebase check on `.learn-node-wrap` background first.

### 6.5 Open questions (not decisions — things the plan could not verify)

- Does the lesson player already have a "skip intro" control? (§3.1 HSK 4 row — verify in code before promising it.)
- Is there a profile/settings surface where the motion toggle's second home would live? (Check at implementation time; §4.3.)
- Lam's phone profile (model/Android/WebView) for the weak-device heuristic — unverified; the heuristic uses `hardwareConcurrency`/`deviceMemory` instead, but a real-device check by Lam would settle the budget.
- The Codex draft (§2.4) — landed 2026-12-11 ~23:22 and folded in (§2.4, §3.2, §4.2, §4.3, §6.1 step 4a, §6.2); its full text is at `/tmp/learn-game-plan-codex-draft.md` on the Muse VM (copied from Oregon).

---

## Appendix — file inventory touched by this round (implementation)

| Area | Files |
|---|---|
| Path page | `src/app/learn/page.tsx` (world class on root, toggle placement) |
| Path UI | `src/components/learn-path.tsx` (world dressing, boss/elite nodes, pronunciation card fix §5, roadside element per world) |
| Player | `src/components/lesson-player.tsx` (combo meter, boss framing, world top bar, skip-intro if missing) |
| Path server | `src/server/path.ts` (`LEVEL_BANDS`, `getPath` world field), `src/server/path-plan.ts` (per-level tables if v2) |
| Lessons | `src/server/lessons.ts`, `src/server/exercises.ts` (only if a §3.2 item is approved) |
| Styles | `src/app/globals.css` (`.learn-world-*`, world keyframes, `.motion-off`, scrim), possibly a new `learn-worlds.module.css` |
| Copy | `messages/vi.json`, `messages/en.json`, `messages/zh.json` (`learn.world*`, `learn.unitBoss`, `learn.motion*`, `learn.worldClear.*`) |
| Data | `scripts/build-path.ts` (`PLAYABLE_LEVELS`), seed/migration story for HSK 3–7–9 |
| Prefs | `prisma/schema.prisma` (User motion pref, if approved) + migration |
| Tests | `tests/e2e/*learn*`, `tests/unit/path-plan.test.ts` (extend), new `tests/e2e/learn-worlds.spec.ts` |
