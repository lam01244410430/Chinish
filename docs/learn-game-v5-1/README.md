## v5 — Vertical game map on the LIVE Learn path layout (Lam 2026-12-12 02:55: "Map dọc thô là như thế này")

**The layout correction — why v4.2's wide panels were replaced.** v4/v4.1/v4.2
built the game map as WIDE horizontal panels (2560×1024, 2.5:1) with the road
running left-to-right across one screen per chapter. Lam corrected this
pointing at the live Learn path screen
(`~/workspace/chinish-learn-remove-pronunciation-shots/after-1920.png`): the
map must be VERTICAL — one long page, narrow centred column (~560px),
chapter banner bars stacked top to bottom, and under each banner 5 circular
lesson nodes winding DOWN in a gentle alternating left/centre/right S,
connected by a thin dashed vertical line, pale clouds at the sides. v5
copies that reference layout exactly (same column width, same banner bars —
current chapter red, upcoming chapters slate-grey, "HSK 1 / Chương N" +
"N/5 bài" right-aligned — same node S, same dashed connector, same clouds)
and layers the game dressing ONTO it: a tall terrain strip behind the
winding path, tile icons inside the nodes, the red-scarf panda beside the
current lesson with its speech bubble. The layout is the reference's; only
the dressing is the game. No chapter tabs anywhere, no pronunciation card.

**The terrain is now a TALL vertical strip, not a cropped wide map.**
First v5 render reused the v4.1 wide maps as a `background-size: cover`
texture — wrong on its face: the wide map's own horizontal dirt road cut
across the strip and clashed with the vertical dashed path. Fixed properly:
`assets-v5/compose-strips-v5.py` composes real vertical strips from the
same Kenney CC0 tiles (35×39 tiles, 560×624 px, exported 2×) with the dirt
road baked in along the EXACT node centres the mockup JS uses (same
Catmull-Rom spline, same offsets [0, +78, −8, −78, +6] px, rows 124 px),
so the HTML nodes sit ON the road and the white dashed SVG connector runs
down its middle. All decoration lives in the two edge bands (x 0–5 and
29–34 tiles), clear of the road, the label stacks and the panda — the
composer refuses any placement on the road or under a node (0 collisions).
Three HSK 1 stages: sparse (Ch.1–4) → growing (Ch.5–8, +2 plots, red
house, signpost, hay, more animals) → golden (Ch.9–10, +2 wheat plots,
blue house, market crates, stronger golden tint). HSK 5 dusk city and
HSK 7–9 hell get their own strips (same road, dusk tint / hell vignette
as before). No drawn art, no Rice Village — same rule as v3–v4.2.

### What changed vs v4.2

- **Layout is the reference, not a map panel:** narrow 560px column (was
  1060px), banner bars per chapter (was one banner per full-screen map),
  5 nodes winding DOWN per chapter (was 5 locations left→right across a
  wide map), dashed vertical connector (was a dirt road + chevrons).
  Chapter progress dots are now one per chapter (C1–C10 for HSK 1).
- **HSK 1 is fully mocked with all 10 chapters** (was 3 chapter screens:
  Ch.1/5/10 only). Ch.1 / Ch.5 / Ch.10 reuse the v4 location names, states
  and mascots; the intermediate chapters (2–4, 6–9) are plain locked nodes
  exactly as the live reference shows them — "Bài N" + "Đã khóa", no place
  names, no icons, no invented lessons — with the nearest stage strip, so
  the long page reads continuously. Ch.5 / Ch.10 show the FUTURE state of
  those chapters; only Ch.1 is the current chapter, so only its banner is
  red (as in the reference, where every later chapter is 0/5 bài).
- **HSK 5 / HSK 7–9:** same vertical pattern with their real terrain,
  3 chapters each (Ch.1 real + Ch.2–3 plain locked on the same strip).
  HSK 2/3/4/6 are structural placeholders only (banner + plain locked
  nodes on paper + slim dashed note bar).
- **Scroll animation is the same GSAP 3.15 + ScrollTrigger choice**
  (local files, no CDN), but per chapter boundary now: incoming chapter
  slides up from y:+60px and fades in from opacity 0.3, outgoing slides
  to y:−40px / 0.4, scrub-linked (verified: mid-transition Ch.1 opacity
  0.7 / y −20, Ch.2 opacity 0.65 / y +30). Motion OFF kills all triggers
  and clears props — verified all 10 inners opacity 1, transform none.
- **Mobile 390:** same vertical winding path, "Bài N" labels only (place /
  status / stars / preview hidden), panda + bubble hidden (no room beside
  a node without covering a label), terrain props baked in the strip stay
  (they are part of the background, not overlays).

### Review fixes (first v5 renders → re-shoot)

1. **Wide-map texture replaced by composed vertical strips** (above) —
   the first render's horizontal road band cutting across the vertical
   path is gone; the baked road now follows the nodes down the page.
2. **State badges were anchored to the wrong box.** `.node-badge` was a
   sibling of the circle, so `top/right` anchored to the whole node box
   (circle + label stack) — the next node's check badge landed on top of
   the previous node's stars (B2's ★★ hidden behind B3's badge, verified
   by a zoomed crop). Fixed: the badge is now a child of `.node-circle`,
   so it sits snug at the circle's top-right, as in v4.
3. **Speech bubble covered the previous node's stars.** Centred on the
   panda, "Bắt đầu thôi!" hid 2 of B1's 3 stars (zoomed crop). Fixed:
   the bubble is shifted 56px outward (away from the node) from the
   panda — B1's ★★★ fully visible now, bubble clear of every label.

### Known, left as-is

- Mid-transition the fixed scroll hint briefly overlaps the incoming
  chapter's content (same transient v4.2 cosmetic — e.g. it sits over the
  HSK 2 placeholder note at load); gone by the end of the boundary.
- On 390px the progress dots overlay the terrain's right edge (the learn
  column is full-width there, no empty margin as on desktop) — the dots
  are small and cover no label. Same v4.2 cosmetic, to revisit at
  implementation.
- The golden stage's warmth is mostly the CSS tint + extra wheat plots —
  the strip ground is the same grass green as Ch.1; the stage change
  reads through plots/houses/animals/tint, not a recolored ground.

### Screenshots (v5)

| File | Shows |
|---|---|
| `hsk1-v5-ch1-1920.png` / `hsk1-v5-ch1-390.png` | Top of the long vertical HSK 1 page: red "Chương 1" banner (1/5 bài), sparse village strip, dirt road winding down through the 5 nodes — B1 done ★★★ (green check), B2 current (red star badge, panda + "Bắt đầu thôi!" clear of all labels, preview 半年 bàn nián), B3–B5 locked, B5 gold-ring boss "Ải cuối chương"; slate "Chương 2" banner peeking below; scroll hint fixed at the viewport bottom; dots C1 (red) / C2–C10. 390: "Bài N" labels only, panda hidden, road + nodes on it. |
| `hsk1-v5-mid-1920.png` / `hsk1-v5-mid-390.png` | **Real mid-transition frame** (boundary progress ~0.5, captured by actually scrolling): Ch.1 slid/faded up at the top, Ch.2 banner + plain locked nodes slid/faded part-way in at the bottom — both partially visible (Ch.1 opacity 0.7 / y −20, Ch.2 opacity 0.65 / y +30). 390 shows the same crossfade at phone width. |
| `hsk1-v5-ch5-1920.png` | Ch.5 mid-page: village growing (extra plots, red house bottom-right), warm tint; B1–2 done, B3 current (panda `happy`, "Đi tiếp nào!"), B4–5 locked; dots show C5 active. |
| `hsk1-v5-ch10-1920.png` / `hsk1-v5-ch10-390.png` | Ch.10 at the bottom: golden mature village (wheat plots, blue + red houses, market crates, golden tint), B1–4 done, boss Bài 5 current (panda `celebrate`, "Sắp xong HSK 1!", gold ring, "Trùm cuối HSK 1"), dots show C10 active, legend + footer visible. |
| `hsk1-v5-ch1-off-1920.png` / `hsk1-v5-ch1-off-390.png` | Motion OFF: switch grey, state "Tắt", no hint, all 10 chapters fully visible (plain native scrolling, verified opacities all 1). |
| `hsk5-v5-1920.png` / `hsk5-v5-390.png` | HSK 5 same vertical pattern: dusk-city strip (indigo tint, wall blocks), B1–2 done, B3 current (panda `happy`, "Cố lên!"), B4–5 locked, boss "Trùm chương"; dots C1 / C2 / C3. |
| `hsk79-v5-1920.png` / `hsk79-v5-390.png` | HSK 7–9 same vertical pattern: hell strip (dark ground, tan road, torches, skulls, vignette), B1–3 done, B4 current (panda `thinking`, "Tập trung…"), B5 locked boss "Trùm cuối — Địa ngục". |
| `hsk2-v5-1920.png` | HSK 2 structural page: plain grey lock nodes winding down on paper, dashed connector, slim dashed note bar ("Mẫu cấu trúc — chưa có bản đồ", progression rule stated). HSK 3/4/6 are the same pattern (`?world=hsk3|hsk4|hsk6`). |

## v5.1 — Colour-identity fix: each world's ground now carries its own colour (Lam 2026-12-12 03:05: "Chỉnh cho rõ nét màu như bạn nhìn ra")

**The defect (measured, not assumed).** In v5 the worlds were told apart only
by a CSS overlay tint on top of the SAME bright-green grass: the HSK 5 strip
averaged RGB (141, 194, 106) — essentially identical to the HSK 1 sparse strip
(142, 193, 105) — and Ch.10's "golden season" read only through its props
(houses, wheat plots) while the ground stayed green. Peter flagged both on
presenting v5; Lam ordered the fix. v5.1 grades the GROUND ITSELF, in the
strip, so each world is unmistakably distinct at a glance.

**How it was done — grade, not repaint.** `assets-v5-1/compose-strips-v5-1.py`
is the v5 composer unchanged (same tiles, same seeds, same road spline, same
props, same layout) plus an HSV grade applied at 1× before the 2× NEAREST
export. Only green-dominant pixels (hue 58°–162°, saturation > 0.2 — grass,
trees, bushes) are hue-shifted; the tan dirt road, houses, fences, plots and
props keep their own colours. Strip mean RGBs, before → after:
- HSK 1 Ch.1–4 sparse / Ch.5–8 growing: **unchanged** (142, 193, 105) /
  (142, 191, 104) — re-exported byte-identical to v5; Ch.1 is the control.
- HSK 1 Ch.9–10 golden: (143, 189, 104) → **(212, 178, 81)** — grass hue-shifted
  to ~41° golden-amber, saturation ×1.35, value ×1.08. Trees turn autumn-gold
  too; the wheat plots, red/blue houses and tan road are untouched. The CSS
  `tint-golden` overlay was SOFTENED (0.24 → 0.16 top alpha) because the ground
  now does the work.
- HSK 5 dusk city: (141, 194, 106) → **(159, 123, 153)** — grass hue-shifted to
  dusky purple-mauve (~281°, saturation ×0.55, value ×0.82) with a baked
  vertical wash: warm amber light at the top (low sun, up to 20%) fading into
  dusky purple shadow at the bottom (up to 22%). The warm tan road stays amber,
  so road-vs-ground now reads sunset-lit street vs dusk ground; the orange-roof
  house icons and amber trees pick up the sunset warmth. The CSS `tint-dusk`
  was reworked to match: warm amber top → dusky purple bottom (was flat indigo).
- HSK 7–9 hell: (128, 68, 59) → **(119, 60, 50)** — layout untouched; only a mild
  deepen (red pixels value ×0.94, saturation ×1.08; vignette 0.55 → 0.62) so hell
  reads a touch darker against the now-brighter golden / purple worlds.

**Also removed (standing rule): the "Bản đồ: …" subtitle line under
"Lộ trình học"** — it was a dev note, not production UI. `mockup-v5-1.html`
drops the `.world-chip` div (and the two JS lines that filled it) and
`mockup-v5-1.css` drops the `.world-chip` rule. Nothing else moved: same
narrow column, same banners, same 5-node S, same panda, same GSAP
ScrollTrigger scrub, same motion-off toggle (verified: all 10 chapter
opacities 1 with `motion=off`).

### Screenshots (v5.1)

| File | Shows |
|---|---|
| `hsk1-v5-1-ch1-1920.png` / `hsk1-v5-1-ch1-390.png` | **Control — green unchanged:** Ch.1 top of page, sparse green village strip (byte-identical to v5), B1 done ★★★, B2 current (panda + "Bắt đầu thôi!"), subtitle line under "Lộ trình học" gone. 390: "Bài N" labels only, panda hidden. |
| `hsk1-v5-1-ch10-1920.png` / `hsk1-v5-1-ch10-390.png` | **Ch.10 golden — ground itself golden-amber:** whole strip reads autumn wheat-field gold at a glance (not just the props); autumn-gold trees, blue + red houses and tan road unchanged; B1–4 done, boss Bài 5 current (panda `celebrate`, "Sắp xong HSK 1!", gold ring, "Trùm cuối HSK 1"), dots show C10 active, legend + footer visible. |
| `hsk5-v5-1-1920.png` / `hsk5-v5-1-390.png` | **HSK 5 dusk — unmistakably sunset:** dusky purple-mauve ground with warm amber light at the top, amber trees, warm tan road against the purple ground; B1–2 done, B3 current (panda `happy`, "Cố lên!"), B4–5 locked, boss "Trùm chương"; dots C1 / C2 / C3. |
| `hsk79-v5-1-1920.png` / `hsk79-v5-1-390.png` | **HSK 7–9 hell — same layout, slightly deeper:** dark red-brown ground, tan road, torches, skulls, stronger vignette; B1–3 done, B4 current (panda `thinking`, "Tập trung…"), B5 locked boss "Trùm cuối — Địa ngục". |
| `hsk1-v5-1-ch1-off-1920.png` / `hsk1-v5-1-ch1-off-390.png` | Motion OFF: switch grey, state "Tắt", no hint, all 10 chapters fully visible (plain native scrolling, verified opacities all 1). |

## v4.2 — One long vertical scroll page per world, real GSAP scroll transition (Lam 2026-12-12 02:39: "cuộn xuống — một trang dài, không tab chương riêng")

**Scope (Lam's 02:39 clarification): the long scroll is NOT only for HSK 1
— it applies to ALL worlds (HSK 2, 3, 4, 5, 6, 7–9 too).** Every world is
one long scroll page with its chapters stacked vertically and the same GSAP
ScrollTrigger transition between chapter screens; no separate chapter tabs
anywhere. Template: `mockup-v4-2.html` + `mockup-v4-2.css`, re-shoot with
`shoot-mockups-v4-2.sh` (`?world=hsk1|hsk2|…|hsk79`, `&motion=off`).
v1–v4.1 files are kept untouched for comparison. **No art was drawn for
v4.2 either** — same Kenney CC0 tiles, same "arrangement only" rule
(v4.1 maps reused as-is; no new maps composed).

### v4.2.1 layout fix — chapter screens are no longer 100svh (2026-12-12)

**Defect (verified on the v4.2 screenshots):** each chapter screen was
`min-height: 100svh` with its content vertically centred, but a screen's
content is only ~523px tall at 1920px (banner 83px + map 424px) and
~240px at 390px — so centring left ~278px / ~302px of dead grey above
*and* below every screen. At load the Ch.1 banner sat ~278px below the
HSK tabs; mid-transition there was ~600px of empty grey between the
Ch.1 map and the Ch.5 banner, so the scroll transition read as dead
space, not a screen change.

**Why the map cannot just flex-grow to fill 100svh (measured, not
assumed):** the map PNG is 2560×1024 (2.5:1), so at the 1060px column
its natural height is 424px while a filled 1080px screen wants ~925px
— a 2.18× vertical stretch (4.86× at 390px: 710px wanted vs 146px
natural). `background-size: cover` is no better: it would crop ~59% of
the width at 1920px (~80% at 390px), cutting off Bài 1 / Bài 5 and the
road ends. Filling a viewport-height screen with a 2.5:1 map without
distortion is genuinely impossible at both widths, so it was **not**
forced.

**Fix (`mockup-v4-2.css` only, no HTML/JS change):** screens are now
content-height and top-aligned (`min-height` + `justify-content:center`
removed; `.screen-inner` is a column flex with banner fixed on top and
the map taking the rest). Screens stack with only the 28px+28px section
padding between them. GSAP trigger/timing untouched (same scrub
timeline, same `y`/`opacity` values); the mid-transition frame still
reads progress exactly 0.5. One knock-on effect, fixed with CSS:
with short screens the last boundary's trigger could no longer
complete (the page ended while Ch.10 was still faded at ~0.68), so
`.learn::after` adds 340px of end-of-page scroll room — Ch.10 now
settles at progress 0.917 (opacity ~0.94), exactly as in v4.2. That
room is visible as plain page background *below the footer* at the very
bottom of the Ch.10 shot; it is end-of-page space, not a gap between
screens. (Also noted: with short screens adjacent boundaries' scroll
ranges now overlap by ~half a viewport; probed live — the outgoing
screen follows the later boundary's tween smoothly, no pop or stuck
frame — and the mid shot is captured before the overlap starts.)

**Verified after re-shoot (all 13 files, same names, `shoot-mockups-v4-2.sh`):**
pixel-measured on the new PNGs — (a) Ch.1 banner starts ~0–9px below
the HSK tabs (was ~278px); (b) mid-transition grey between the Ch.1
map and the Ch.5 banner is ~138px at 1920px (was ~600px), most of it
the GSAP enter/exit offsets themselves (±110px/+55px/−35px), with both
maps visible at once; (c) Ch.10 reads correctly (golden map, boss Bài 5
current, panda above the boss, "Sắp xong HSK 1!", C10 dot active,
legend + footer visible). 390px: same — banner tight under the tabs,
"Bài N" labels only, both maps visible mid-transition. Motion OFF
still plain native scrolling (all inners opacity 1). Tiles are
undistorted throughout — map height is still the natural 424px /
146px, markers stay on the road.

### Library research — GSAP 3.15 + ScrollTrigger (chosen, verified by download)

| | |
|---|---|
| Library | **GSAP 3.15.0 + ScrollTrigger 3.15.0**, downloaded locally into this folder as `gsap.min.js` (72,927 B) + `ScrollTrigger.min.js` (44,575 B) — referenced by the mockup file, **no CDN hotlink** |
| Licence | Free since April 2025: all plugins incl. ScrollTrigger are free under the **GreenSock standard licence** (file headers: "Subject to the terms at https://gsap.com/standard-license") — no paid licence needed for Chinish |
| Size | ~44 KB gzipped with ScrollTrigger |
| Production fit | React 19 / Next.js 15 compatible via `@gsap/react` `useGSAP` |
| Rejected | **Motion** — no native pin, needs a sticky-CSS workaround; **Lenis** — smooth scroll only, not animation, not needed; **fullPage.js** — GPLv3, Chinish is proprietary, would need a paid commercial licence |

### How the transition is built (real animation, not a screenshot trick)

Per boundary between chapter screen *i* and *i+1*, **one scrub-linked
GSAP timeline**: trigger = screen *i+1*, `start: "top bottom"` (screen
enters the viewport), `end: "top top"` (screen reaches the top),
`scrub: true` — the animation is driven by the scroll position itself, so
it plays forward scrolling down and **reverses scrolling back up**.
- Incoming screen-inner: slides up from `y: +110px` and fades in from
  opacity 0.25 (the chapter banner crossfades with it — it sits inside
  `.screen-inner`).
- Outgoing screen-inner: slides up to `y: −70px` and fades to 0.35.
- Transform/opacity only (GPU-friendly, no layout work). The first screen
  has no enter animation — it is fully visible at page load.
- Verified numerically, not just visually: at boundary progress ~0.5 the
  shoot script reads the real computed styles — screen 1 `opacity 0.675 /
  y −35px`, screen 2 `opacity 0.625 / y +55px` (both maps partially
  visible = a genuine mid-transition frame). At the bottom, screen 3
  settles at opacity ~0.94 (trigger 90 px short of its end point so the
  banner stays clear of the sticky header).

### Motion-off disables the scroll animation too

The toggle is now **live** (click it — v4.1's was query-param only):
OFF kills all ScrollTriggers and clears the inline GSAP props, so the page
becomes plain native scrolling with every section fully visible (verified:
all three inners `opacity 1, transform none`, `fxTriggers 0`); the CSS
ambient animations stop too (`body.motion-off`, as in v4.1). ON rebuilds
the triggers (verified live: toggle OFF → ON → 2 fx triggers back, and a
mid-scroll check reads opacity 0.625 again). Production: persist per
account; the mockup keeps toggle state (+ `?motion=off` for screenshots).
With motion OFF the scroll hint is hidden (no GSAP to fade it, and a fixed
pill would sit over every later screen).

### What changed vs v4.1

- **Chapter pills GONE** — the "Chương 1 / Chương 5 / Chương 10" pill row
  is removed entirely. The three HSK 1 chapter maps stack vertically as
  three `~100svh` sections (Ch.1 → Ch.5 → Ch.10), same v4.1 stretched road
  and maps, same lesson states, same panda/bubble placement.
- **HSK world tabs STAY** (they switch worlds — each world is its own long
  scroll page). Worlds with no real map yet (HSK 2/3/4/6) are dimmed but
  still open their structural page.
- **Scroll hint** at the bottom of Ch.1: "Cuộn xuống để sang Chương 5 ↓"
  (per world: "…sang Chương tiếp theo ↓"). Fixed to the viewport bottom so
  it is visible on load, and faded out by the first boundary timeline.
- **Slim chapter progress indicator**: 3 dots fixed on the right edge
  (C1 / C5 / C10; "Tiếp" for a structural next chapter), active dot red,
  click scrolls to that screen. Dots keep tracking even with motion OFF.
- **Sticky floating Chinish header stays** at top, as in v4.1.
- Ambient + tints are now rendered **per screen** (conditional in JS),
  not gated by `body[data-world]` — several screens share one page.

### Which worlds are fully mocked vs structural pattern

| World | Status in v4.2 |
|---|---|
| **HSK 1** | **Fully mocked** — 3 real chapter screens (Ch.1 sparse → Ch.5 growing → Ch.10 golden), v4.1 maps + lesson states + panda/bubble |
| **HSK 5** | Real map screen (Ch.1 dusk city) + structural placeholder screen for the next chapter (same pattern, rule stated, no new map) |
| **HSK 7–9** | Real map screen (Ch.1 hell) + structural placeholder screen for the next chapter (same pattern, rule stated, no new map) |
| **HSK 2 / 3 / 4 / 6** | **Structural pattern only** — two placeholder screens each (Chương 1 + Chương tiếp theo), dashed panel stating the chapter-progression rule (same as HSK 1: same road, scene grows per chapter). No invented lessons, no invented progress, no drawn art; a real tile map swaps in later without changing the page structure |

### Review fixes (first v4.2 renders → re-shoot)

1. **Scroll hint was below the fold.** First render put the hint at the
   bottom of the 100svh first screen, but the screen starts ~250px down
   the page (header + title + tabs) — the hint sat at ~1304px, invisible
   until the user had already scrolled. Fixed: the hint is now
   `position: fixed` at the viewport bottom (visible on load, fades on
   the first boundary, returns when scrolling back up).
2. **Progress-dot label overflow on placeholder worlds.** The dot label
   was built as `"C" + chapter`, but placeholder chapters are strings
   ("Chương 1") — the first HSK 2 dot rendered "CChương 1" spilling out
   of the circle. Fixed: extract the number (`C1`) / "Tiếp" for the next
   chapter. Verified in the re-shoot.
3. Known, left as-is: **mid-transition the fading hint briefly overlaps
   the incoming banner** (fixed pill vs sliding banner, ~50% faded at
   progress 0.5) — transient, gone by the end of the boundary; and on
   **390px the progress dots overlay the map/banner right edge** (the
   learn column is full-width there, no empty margin as on desktop) — the
   dots are small and cover no label. Both are mockup-level cosmetics to
   revisit at implementation, not blockers for Lam's review.

### Screenshots (v4.2)

| File | Shows |
|---|---|
| `hsk1-v4-2-ch1-1920.png` / `hsk1-v4-2-ch1-390.png` | Top of the long HSK 1 page (Ch.1 screen): no chapter pills; sticky header; panda beside Bài 2, bubble "Bắt đầu thôi!" clear of all labels; scroll hint "Cuộn xuống để sang 5 ↓" fixed at the viewport bottom; dots C1 (red) / C5 / C10 on the right. 390: "Bài N" labels only, all fit. |
| `hsk1-v4-2-mid-1920.png` / `hsk1-v4-2-mid-390.png` | **Real mid-transition frame** (boundary progress ~0.5, captured by actually scrolling): Ch.1 map slid/faded up at the top, Ch.5 banner + map slid/faded part-way in at the bottom — both partially visible; hint half-faded mid-screen. 390 shows the same crossfade at phone width. |
| `hsk1-v4-2-ch10-1920.png` / `hsk1-v4-2-ch10-390.png` | Ch.10 at the bottom: mature golden village, boss Bài 5 current, panda above the boss, bubble "Sắp xong HSK 1!"; dots show C10 active; hint gone. |
| `hsk1-v4-2-ch1-off-1920.png` / `hsk1-v4-2-ch1-off-390.png` | Motion OFF: switch grey, state "Tắt", no hint, map static, all sections fully visible (plain native scrolling). |
| `hsk5-v4-2-1920.png` / `hsk5-v4-2-390.png` | HSK 5 same pattern: dusk-city map (panda beside Bài 3, "Cố lên!"), dots C1 / "Tiếp", hint "…sang Chương tiếp theo ↓". |
| `hsk79-v4-2-1920.png` / `hsk79-v4-2-390.png` | HSK 7–9 same pattern: hell map (panda upstream-left of Bài 4, "Tập trung…", boss tag "Trùm cuối — Địa ngục"), dots C1 / "Tiếp". |
| `hsk2-v4-2-1920.png` | HSK 2 structural page: dashed placeholder panel ("Mẫu cấu trúc — chưa có bản đồ", progression rule stated), dots C1 / "Tiếp" fixed after the label-overflow fix. HSK 3/4/6 are the same pattern (`?world=hsk3|hsk4|hsk6`). |

## v4.1 — Road stretched straighter + overlay-placement fixes (Lam 2026-12-12 02:20: "uốn lượn thẳng ra hơn nữa")

v4's S-curve was too tight/compact — the switchbacks folded back on
themselves in a short space. v4.1 stretches the road out: **longer,
gentler, more flowing arcs; waypoints spread further apart; the curve
elongates horizontally so the path reads as one long winding trail
rather than a tight folded S.** Template: `mockup-v4-1.html` +
`mockup-v4-1.css`, re-shoot with `shoot-mockups-v4-1.sh`
(`?world=hsk1&chapter=1|5|10`, `?world=hsk5|hsk79`, `&motion=off`).
v1–v4 files are kept untouched for comparison. **No art was drawn for
v4.1 either** — same Kenney CC0 tiles, same "arrangement only" rule
(pack zips + hashes in `assets-v3/SOURCES.md`, composer
`assets-v4-1/compose-maps-v4-1.py`).

### What stretched vs v4

- **Map panel widened to 80×32 tiles (aspect 2.5:1, was 56×35 ≈ 1.6:1)**
  so the curve has room to breathe — the panel was widened, the curve
  was NOT squashed into the old panel. Map ground is 1280×512 px
  (exported 2×, 2560×1024), same 16px tiles.
- **The road now flows left → right across the whole map, never folding
  back:** waypoints B1 (11,12) → B2 (26,7) → B3 (44,13) → B4 (62,8) →
  B5 boss (72,14); x strictly increases (verified: min dx between
  spline samples 0.0, no fold-back), legs 15/18/18/10 tiles of run, max
  turn between dense spline samples 2.13° (was 30.06° at v4's tightest
  hook — v4.1 has no hook at all, just gentle arcs). Road cells 208,
  x span 10→73, y span 6→15. Same shared-code rule as v4: the composer
  stamps the road into the PNGs with the same Catmull-Rom spline and
  the same waypoints the mockup JS uses, so markers sit exactly ON the
  dirt road.
- **The road no longer fills the panel vertically** (y span only
  6→15 of 32 rows), so the wide flat map exposed an empty middle band
  and a big empty bottom half. Filled with arrangement only: HSK 1 Ch1
  gains two fence rows + two bushes at rows 17–18; HSK 5 gains a hay
  bale, a fence row and a wall block at rows 24–26. The hell map's
  bottom half stays intentionally sparse (dark + embers is the mood).
- **Chapter progression unchanged from v4** (Ch.1 sparse village →
  Ch.5 growing village → Ch.10 golden mature village; HSK 5 dusk city,
  HSK 7–9 hell), same lesson states, same mascots/bubbles, same HSK
  tabs, chapter pills, unit banner, no pronunciation card, mobile 390
  "Bài N" labels only.

### Review fixes (first v4.1 renders → re-shoot): the road was right, the overlays were not

Reviewing the first v4.1 renders found three overlay defects (verified
by zoomed crops); the spline was NOT the problem and is unchanged:

1. **Mascot covered the current lesson's label.** The panda used to sit
   diagonally off the marker (96px, anchored by its feet) with the
   bubble inside it — Ch.1: panda over "Ruộng lúa"; Ch.5: bubble over
   B2's label; Ch.10: bubble over B4's label. Fixed: the panda is now
   **72px, centred on the marker's icon height** (`translate(-50%,-50%)`),
   standing **beside** the marker — downstream (+10% of map width) when
   the next leg is long (≥ 14 tiles: B1/B2/B3), upstream (−10%) when the
   next leg is short (B4→B5 is only 10 tiles, so B4's panda stands left
   of it). At icon height it clears the marker's own label stack (starts
   9.5% below the marker) and the neighbouring markers. **The boss is
   the exception:** no room beside it (B4's labels at the same height on
   the left, the map edge on the right), so the Ch.10 panda stands
   **above the boss icon**, centred on it.
2. **Speech bubble is a separate element now** (`.map-bubble`), floating
   **above the mascot**, centred on it — never over a label. Hidden on
   mobile (the map is 143px tall there, no room). The old `.flip`
   bubble-inside-mascot rules are gone.
3. **B5's lock badge was clipped by the map's right edge** (HSK 7–9:
   only a sliver of the grey lock circle was visible) and **B1's number
   badge sat 2px off the left edge on mobile.** Fixed by moving the
   endpoints inward: B1 (6,12)→(11,12), B5 (74,14)→(72,14). Both badges
   are now fully visible with margin, verified by a zoomed crop.
4. **Compass moved top-right → top-left.** The boss panda standing above
   the B5 icon would touch the compass's bottom-left corner at
   top-right; top-left is clear in every world (B1 sits mid-height on
   the left). Compass is still hidden on mobile.
5. **Chevrons moved from the leg midpoint (t=0.5) to t=0.68** (2/3 along
   the leg): with the mascot beside the marker at icon height, a
   midpoint chevron on the leg leaving the current lesson lands under
   the panda. Last leg (B4→B5, short): t=0.6 desktop / t=0.3 mobile
   (the boss icon is relatively huge at 390px). All four chevrons
   verified visible and clear of mascot, icons and labels in the
   re-shoot.

### Screenshots (v4.1)

| File | Shows |
|---|---|
| `hsk1-v4-1-ch1-1920.png` / `hsk1-v4-1-ch1-390.png` | HSK 1 Ch.1 — sparse village on the stretched road: B1 number badge fully visible; panda (72px) beside Bài 2 at icon height, bubble "Bắt đầu thôi!" floating above it; "Bài 2 · Ruộng lúa / Bắt đầu / 半年 bàn nián" fully readable; compass top-left; new fences + bushes in the middle band. |
| `hsk1-v4-1-ch1-off-1920.png` / `hsk1-v4-1-ch1-off-390.png` | Motion OFF: switch grey, state "Tắt", map static (cloud shadows hidden). |
| `hsk1-v4-1-ch5-1920.png` / `hsk1-v4-1-ch5-390.png` | HSK 1 Ch.5 — village growing on the stretched road: panda beside Bài 3 (well), bubble "Đi tiếp nào!" above it; B2's label "Bài 2 · Ruộng lúa / Ôn lại ★★" fully readable; red house + signpost + hay, warm tint. |
| `hsk1-v4-1-ch10-1920.png` / `hsk1-v4-1-ch10-390.png` | HSK 1 Ch.10 — mature golden village: panda standing ABOVE the boss (Kho thóc), bubble "Sắp xong HSK 1!" above the panda; B4's "Bài 4 · Cổng làng / Ôn lại ★" and B5's "Bài 5 · Kho thóc / Bắt đầu / Trùm cuối HSK 1" both fully readable; B5 "5" badge fully visible. |
| `hsk5-v4-1-1920.png` / `hsk5-v4-1-390.png` | HSK 5 dusk city on the stretched road: panda beside Bài 3 (Nhà mái ngói), bubble "Cố lên!" above it; B5 lock badge fully visible, boss tag "Trùm chương" inside the map; new hay + fence + wall block in the bottom band. |
| `hsk79-v4-1-1920.png` / `hsk79-v4-1-390.png` | HSK 7–9 hell on the stretched road: panda upstream-left of Bài 4 (Cổng dung nham, short leg to the boss), bubble "Tập trung…" above it; B5 lock badge FULLY visible now (zoomed crop verified — grey lock circle with margin to the map edge), boss tag "Trùm cuối — Địa ngục" inside the map. |

## v4 — Smooth winding road + a village that grows (Lam 2026-12-12 01:55, two binding points)

v3's map, but the two things Lam flagged on the v3 implementation
screenshots are fixed. Template: `mockup-v4.html` + `mockup-v4.css`,
re-shoot with `shoot-mockups-v4.sh`
(`?world=hsk1&chapter=1|5|10`, `?world=hsk5|hsk79`, `&motion=off`).
v1–v3 files are kept untouched for comparison. **No art was drawn for v4
either** — same Kenney CC0 tiles, same "arrangement only" rule (see
`assets-v4/SOURCES.md` + `assets-v4/compose-maps-v4.py`).

### 1. Smooth winding road, not right angles

The v3 road was a rectangular serpentine (straight bands + 90° corners).
The v4 road is **one smooth, flowing S-curve**: a uniform Catmull-Rom
spline through the five lesson waypoints — B1 (10,7) → B2 (40,8) → B3
(16,16) → B4 (42,23) → B5 boss (28,28) on the 56×35 tile grid — stamped
into the map PNGs as a ~3-tile-wide dirt band that follows the curve
(`assets-v4/compose-maps-v4.py`, same spline math reproduced in
`mockup-v4.html`, so the HTML markers sit exactly ON the dirt road).
The curve flows top-left → sweep right and down → hook left and down →
sweep right and down → curve back left-down to the boss at bottom-centre.
No straight bands, no corners, no cusp (max turn between dense spline
samples 30.06° at the tightest hook — a smooth bend, not a corner).
Direction chevrons sit **on the curve, one per leg at its midpoint,
rotated to the tangent** — they always point the way the road is going.
Numbered badges 1–5 stay on the markers; the legend note now reads
"Đi theo con đường uốn lượn: Bài 1 → Bài 2 → Bài 3 → Bài 4 → Bài 5".

### 2. Design evolves as you go further — not the same frame repeated

In the v3 implementation screenshots all 10 HSK 1 chapters looked
identical (same map copy-pasted). V4 shows progression two ways:

- **Within HSK 1 — three chapter maps, same road, same five places, a
  village that grows.** Ch1 is the sparse starting village (v3 decoration
  level: 3 paddy plots, 3 animals, 1 well). Ch5 adds 2 plots, more crops /
  flowers / fences, a second animal pair — and a **red house appears** on
  the bottom-right pocket, plus a signpost and hay. Ch10 is a mature
  village: **7 plots, a second (blue) house + market crates**, 7 animals,
  108 flower tiles, more trees and fences — and the palette shifts warm
  (Ch5 tint) then **golden** (Ch10 tint, late-summer CSS tint over the real
  tiles). The chapter pills under the HSK tabs (Chương 1 · làng nhỏ /
  Chương 5 · làng lớn dần / Chương 10 · mùa vàng) switch between them, so
  the three screenshots side by side show the growth. Progress travels
  too: Ch1 has Bài 1 done + Bài 2 current (panda `wave`, "Bắt đầu thôi!",
  preview 半年 bàn nián — the only real word shown, as in v3); Ch5 has
  Bài 1–2 done + Bài 3 current (panda `happy`, "Đi tiếp nào!"); Ch10 has
  Bài 1–4 done + the **boss current** (panda `celebrate`, "Sắp xong HSK 1!",
  boss tag "Trùm cuối HSK 1", banner 4/5 bài, tab "HSK 1 · 92%").
- **Across HSK levels the change is bigger**, as in v3 (rice → dusk city →
  hell), now on the same smooth road: HSK 5 dusk city (indigo tint +
  lantern dots, panda `happy` at Bài 3) and HSK 7–9 hell (dark dungeon
  ground + tan road + torches + embers, panda `thinking` at Bài 4).

### What changed vs v3 (mechanics)

- **Road geometry is shared code:** one `WAYPOINTS` list + one Catmull-Rom
  implementation in the Python composer and in the mockup JS — the road
  in the PNG and the markers/chevrons in the HTML cannot drift apart.
  Decorations are collision-checked against the road cells and refused
  loudly (three placements were moved while composing v4).
- **Chevrons: 2 per leg → 1 per leg, at the midpoint.** The first v4
  draft put 2 per leg (t=0.33/0.66); the t=0.33 chevron on the leg leaving
  Bài 4 landed on top of that lesson's label (verified by a zoomed crop).
  The midpoint is farthest from both endpoint labels, so one chevron per
  leg is the fix — verified clean in the re-shoot.
- **Waypoints moved inward (B1 y 5→7, B5 y 29→28).** At 390px the lesson
  box is centred on icon+labels, so B1's number badge was clipped by the
  map's top edge and B5's "Bài 5" label by the bottom edge (verified by
  zoomed crops). Centres are now 21.4% / 81.4% of map height; both boxes
  fit. Same geometry as v3 had the same clipping — v4 fixes it.
- **Motion:** unchanged from v3 (cloud shadows, lantern dots, embers are
  pure CSS; toggle OFF stops them — verified in `hsk1-v4-ch1-off-*`).
  The Ch10 plot that collided with the moved road was shifted 2 tiles
  left in the composer (collision-checked, not hand-tweaked in the PNG).

### Screenshots (v4)

| File | Shows |
|---|---|
| `hsk1-v4-ch1-1920.png` / `hsk1-v4-ch1-390.png` | HSK 1 Ch.1 — sparse starting village on the smooth S-curve road: Nhà gấu → Ruộng lúa (current, panda `wave`, "Bắt đầu thôi!", preview 半年 bàn nián) → Giếng làng → Cổng làng → Kho thóc (boss). Bài 1 done 3★. Chapter pills show "Chương 1 · làng nhỏ" active. |
| `hsk1-v4-ch1-off-1920.png` / `hsk1-v4-ch1-off-390.png` | Motion OFF: switch grey, state "Tắt", map static. |
| `hsk1-v4-ch5-1920.png` / `hsk1-v4-ch5-390.png` | HSK 1 Ch.5 — the village growing: 5 plots, red house + signpost + hay, warm tint; Bài 1–2 done, Bài 3 current (panda `happy`, "Đi tiếp nào!"), banner 2/5 bài, tab "HSK 1 · 42%". |
| `hsk1-v4-ch10-1920.png` / `hsk1-v4-ch10-390.png` | HSK 1 Ch.10 — mature golden village: 7 plots, two houses + market crates, golden tint; Bài 1–4 done, boss Bài 5 current (panda `celebrate`, "Sắp xong HSK 1!", tag "Trùm cuối HSK 1"), banner 4/5 bài, tab "HSK 1 · 92%". |
| `hsk5-v4-1920.png` / `hsk5-v4-390.png` | HSK 5 dusk city on the smooth road: indigo tint, lantern dots, stone walls; panda `happy` at Nhà mái ngói (Bài 3, current), Bài 1–2 done, Hoàng cung boss locked. |
| `hsk79-v4-1920.png` / `hsk79-v4-390.png` | HSK 7–9 hell on the smooth road: dark dungeon ground, tan S-curve road, skulls, tombstones, torches, embers; panda `thinking` at Cổng dung nham (Bài 4, current), Bài 1–3 done, Cổng quỷ boss locked. No lava river — no verified lava tile (as in v3). |

## v3 — Sequence road on a ready-made map (Lam 2026-12-11 23:51: "tôi muốn bản đồ đi theo dãy như ban đầu cơ" + 23:52: "không tự vẽ, tìm những nguồn có sẵn")

v2's top-down map, but the lesson locations now follow **one continuous
winding road in strict lesson order** — exactly like the original vertical
zig-zag sequence, drawn as a top-down trail across the map. Template:
`mockup-v3.html` + `mockup-v3.css`, re-shoot with `shoot-mockups-v3.sh`
(`?world=hsk1|hsk5|hsk79`, `&motion=off`). v1/v2 files are kept untouched for
comparison. **No art was drawn for v3** — the map ground and every location
marker are real ready-made assets (Kenney CC0 tiles, see `assets-v3/SOURCES.md`).

### What changed vs v2

- **Sequence is the structure:** the locations are no longer scattered around
  the panel. One serpentine dirt road runs Bài 1 → Bài 5 down the map —
  top band left→right (Bài 1 → Bài 2), right column down (→ Bài 3), middle
  band right→left (→ Bài 4), left column down, bottom band to the boss at
  bottom-centre (Bài 5). The order is readable at a glance three ways:
  numbered badges 1–5 on the markers (red circle, white number), direction
  chevrons (›) on each road segment pointing the way, and the legend note now
  reads "Đi theo con đường: Bài 1 → Bài 2 → Bài 3 → Bài 4 → Bài 5".
- **Ready-made art, not drawn:** the SVG terrain (paddy plots, river, street
  grid, lava river, cracks) is gone. The map ground is a 56×35 tile map
  composed from Kenney CC0 packs — Tiny Town (HSK 1 grass/dirt/trees, HSK 5
  ground/walls), Tiny Farm (HSK 1 paddy plots, crops, barn, animals),
  Tiny Dungeon (HSK 7–9 dark ground, tan road, skulls, torches, chests) —
  composed by `assets-v3/compose-maps.py`, bundled locally in `assets-v3/`
  (zips + extracted packs + composed `map-*.png` + `marker-*.png`). All three
  packs are CC0 (public domain, credit optional); every zip's SHA-256 was
  verified against an independently published value before extraction
  (Tiny Town `9768692d…`, Tiny Farm `a06f75f3…`, Tiny Dungeon `c109438a…`).
  The itch.io "Rice Village" pack was **not** used — its licence was never
  verified. Direct kenney.nl downloads are bot-blocked; the OpenGameArt
  mirrors were used and hash-verified. Full per-world tile list in
  `assets-v3/SOURCES.md`.
- **Location markers are real tile sprites:** house / field / well / gate /
  barn (HSK 1), sign / sacks / red house / gate / blue house (HSK 5),
  skull / red torch / cave doorway / portcullis / red monster (HSK 7–9) —
  cropped from the same packs, upscaled 2× nearest-neighbour. Same lesson
  names, states and boss tags as v2; only the icon source changed.
- **What the tiles could not cover:** there is no verified lava tile in these
  packs (Dungeon 9–11 are wall tops with an orange band, not a lava flow), so
  the HSK 7–9 map has **no lava river** — hell is dark ground + tan road +
  torches + CSS embers instead. HSK 5's ground reuses HSK 1's grass tiles
  (on a dirt base the road's grass fringe read as bright green tape); the
  dusk identity is the indigo CSS tint overlay + lantern dots + city props.
  Both are honest placeholders of the constraint, not drawn workarounds.
- **Mascot placement fixed for the new geometry:** the current location can
  now sit at the top-right corner (HSK 1 Bài 2) or right-middle (HSK 5 Bài 3),
  so the panda stands LEFT of the marker there (bubble flips left too) and
  BELOW the marker on the top row — otherwise it was clipped by the map edge
  and covered the compass / "Bài 2" label. HSK 7–9 Bài 4 (left-middle) is
  unchanged. Mobile 390: compass and boss tag are hidden (the compass
  collided with the top-right icon; the boss tag clipped below the map —
  the gold ring already marks the boss).
- **Motion:** unchanged from v2 (cloud shadows, lantern dots, embers are
  pure CSS; toggle OFF stops them — verified in `hsk1-v3-off-*`). The v2
  paddy-sheen and lava-pulse animations are gone with the SVG terrain.
- **Defects found and fixed during review:** (1) first compose pasted tiles
  without their alpha mask, leaving transparent holes that rendered as black
  boxes around trees/sprites, and the dungeon base fill used tiles 1–3 which
  include grey window-frame pieces — base is now one plain tile + sparse
  sprinkles; (2) the 3×3 dirt block stamped as a whole showed a green seam
  every 3 tiles (corner tiles carry a full grass column) — the road is now
  stamped per tile (13/25/37 horizontal, 24/25/26 vertical), continuous dirt
  with grass edges only top/bottom (or left/right); (3) the orange torch
  (Dungeon 125) read too dark at 46px — switched to the red torch (127).

### Screenshots (v3)

| File | Shows |
|---|---|
| `hsk1-v3-1920.png` / `hsk1-v3-390.png` | HSK 1 rice map from real tiles: grass, paddy plots with crops, dirt serpentine road 1→5 (house → field → well → gate → barn boss), numbered badges + chevrons, panda `wave` standing left-below Bài 2 with bubble "Bắt đầu thôi!", preview 半年 bàn nián. Bài 1 done 3★. |
| `hsk1-v3-off-1920.png` / `hsk1-v3-off-390.png` | Motion OFF: switch grey, state "Tắt", map static. |
| `hsk5-v3-1920.png` / `hsk5-v3-390.png` | HSK 5 dusk city from real tiles: grass ground under an indigo dusk tint, stone wall blocks, fences, sign, well, lantern dots. Panda `happy` standing left of Nhà mái ngói (Bài 3, current), Bài 1–2 done, Hoàng cung boss locked. |
| `hsk79-v3-1920.png` / `hsk79-v3-390.png` | HSK 7–9 hell from real tiles: dark dungeon ground, tan serpentine road, skulls, tombstones, torches, chests, embers. Panda `thinking` at Cổng dung nham (Bài 4, current), Bài 1–3 done, Cổng quỷ boss (red monster) locked. No lava river — no verified lava tile. |

## v2 — Top-down map (Lam 2026-12-11 23:45: "bản đồ là 1 cái map từ trên xuống và những bài học là những địa điểm")

The v1 vertical zig-zag road is replaced by a **map seen from above**. Template:
`mockup-v2.html` + `mockup-v2.css`, re-shoot with `shoot-mockups-v2.sh`
(`?world=hsk1|hsk5|hsk79`, `&motion=off`). v1 files are kept untouched for comparison.

### What changed vs v1

- **Map, not road:** the learn column (now 1060px wide so the map reads) holds one
  map panel (aspect 900:560) with top-down terrain drawn as SVG — paddy plots,
  river + pond + a bridge where the road crosses it (HSK 1); street grid, rooftop
  blocks, central plaza, moat (HSK 5); ash patches, lava river, cracks, bone
  scatter (HSK 7–9). A dirt/scorched road winds through the map connecting the
  locations in order; a compass rose sits in the map corner; a legend below the
  map reads Đã xong / Đang học / Đã khóa + "Mỗi bài học là một địa điểm trên bản đồ".
- **Lessons are locations:** each Bài is a place with its own top-down icon —
  HSK 1: Nhà gấu (house) → Ruộng lúa (field) → Giếng làng (well) → Cổng làng
  (gate) → Kho thóc (barn, boss "Ải cuối chương"); HSK 5: Quảng trường → Chợ đêm
  → Nhà mái ngói → Cổng thành → Hoàng cung (boss "Trùm chương"); HSK 7–9:
  Bãi xương (skull) → Bàn thờ lửa → Hang tối → Cổng dung nham → Cổng quỷ (boss
  "Trùm cuối — Địa ngục"). Done = jade border + check badge + stars; current =
  pulsing brand-red ring; locked = greyed + lock badge; boss = gold ring + tag.
- **Mascot on the map:** the red-scarf panda stands at the current location
  (same poses as v1: `wave` / `happy` / `thinking`), bubble kept on desktop.
- **Motion, top-down appropriate:** cloud shadows drifting over the rice map
  (two layers at different speeds — parallax), paddy water-sheen shimmer,
  lantern dots pulsing on the dusk city, embers rising + lava glow pulsing in
  hell. Toggle OFF stops everything (verified in `hsk1-v2-off-*`).
- **Mobile 390:** labels collapse to "Bài N" only (place name / status / preview
  hidden) so nothing collides; icons 46px, mascot 52px shifted right of the
  current icon, bubble hidden. Verified in `hsk1-v2-390.png` / `hsk5-v2-390.png` /
  `hsk79-v2-390.png`.
- **Defects found and fixed during review:** the hell lava river first ran across
  the top row of locations (moved to the middle band, clear of all locations);
  the crossed-bones icon and terrain bone piles read as big ✕ close buttons
  (icon redrawn as a skull on a dark tile, terrain bones reduced to small dot
  scatter); the HSK 1 road crossed the river with no crossing (small bridge added).

### Screenshots (v2)

| File | Shows |
|---|---|
| `hsk1-v2-1920.png` / `hsk1-v2-390.png` | HSK 1 top-down rice map: paddy plots, river + pond + bridge, dirt road Nhà gấu → Ruộng lúa (current, panda "Bắt đầu thôi!", preview 半年 bàn nián) → Giếng làng → Cổng làng → Kho thóc (boss). Bài 1 done 3★. |
| `hsk1-v2-off-1920.png` / `hsk1-v2-off-390.png` | Motion OFF: switch grey, state "Tắt", map static (cloud shadows / sheen / mascot bob stopped). |
| `hsk5-v2-1920.png` / `hsk5-v2-390.png` | HSK 5 top-down dusk city: street grid, rooftops, plaza, moat, lantern dots. Panda `happy` at Nhà mái ngói (Bài 3, current), Bài 1–2 done, Hoàng cung boss locked. |
| `hsk79-v2-1920.png` / `hsk79-v2-390.png` | HSK 7–9 top-down hell: lava river in the middle band, cracks, ash, bone dots. Panda `thinking` at Cổng dung nham (Bài 4, current), Bài 1–3 done, Cổng quỷ boss locked. |

### Firecrawl research folded in (`~/workspace/chinish-learn-bg-firecrawl.md`, 2026-12-11 23:46)

- **Used:** parallax layers — the two cloud-shadow layers drift at different speeds
  (70s / 95s) over the fixed map ground, the classic top-down parallax trick;
  CSS-only particles/ambient motion — embers, sheen, lantern glow and lava pulse
  are pure CSS, no JavaScript, so the motion toggle truly stops them (matches the
  plan's performance budget and the file's v1 recommendation).
- **Not used:** Canvas 2D particles for embers — CSS-only embers already meet the
  ≤8 ambient-element cap and stop cleanly with the toggle; canvas would add JS
  cost and a second stop path for no visible gain. Flame effect via canvas +
  CSS blur — no flame element is needed on the map; the lava glow is a CSS pulse.
- **Not used (needs Lam's call first):** illustrated top-down tiles from itch.io /
  CraftPix / OpenGameArt — v2 keeps the plan's CSS/SVG-only art form. If Lam later
  approves illustrated tiles, the file names the "Rice Village" pack series on
  itch.io (fields / festival / inn / onsen / harbor) as the HSK 1 candidate, and
  the CC0 top-down pixel-art pack on Reddit as the safest licence pool — every
  asset still needs its own licence check, CC0 preferred, bundled locally, never
  hotlinked.
- **Followed:** no heavy particle libraries, no video backgrounds (weak phones).

## v1 — Vertical road (superseded by v2 above, files kept)

Standalone preview mockups (HTML + screenshots). **NOT production code** — no repo
files were edited, no branch created, nothing pushed. Lam approves these before
any implementation starts. Built from `~/workspace/chinish-learn-game-plan-codex.md`
(plan approved 2026-12-11 23:28; Codex designed this round per Lam's 23:16 override).

## How to view

**v5.1 (current):** open `mockup-v5-1.html` in a browser — same `?world=` /
`&motion=off` parameters as v5, layout unchanged, ground tints graded per
world (see the v5.1 section above). The "Bản đồ: …" subtitle line is removed.

Re-shoot: `bash shoot-mockups-v5-1.sh` (headless Chromium, Playwright — real
scrolling, real GSAP scrub state). Terrain strips: `python3 assets-v5-1/compose-strips-v5-1.py`.

**v5:** open `mockup-v5.html` in a browser:
- `?world=hsk1` — HSK 1 long vertical page: Chương 1 → 10 stacked, narrow column, winding path
- `?world=hsk5` / `?world=hsk79` — same pattern: real terrain + plain next chapters
- `?world=hsk2|hsk3|hsk4|hsk6` — structural placeholder pages (same pattern, no map yet)
- `&motion=off` — motion toggle OFF (static frame, scroll animation disabled)

Re-shoot: `bash shoot-mockups-v5.sh` (headless Chromium, Playwright — real
scrolling, real GSAP scrub state). Terrain strips: `python3 assets-v5/compose-strips-v5.py`.

**v4.2:** open `mockup-v4-2.html` in a browser:
- `?world=hsk1` — HSK 1 long scroll page: Chương 1 → 5 → 10 stacked
- `?world=hsk5` / `?world=hsk79` — same pattern: real map + structural next chapter
- `?world=hsk2|hsk3|hsk4|hsk6` — structural placeholder pages (same pattern, no map yet)
- `&motion=off` — motion toggle OFF (static frame, scroll animation disabled)

**v4:** open `mockup-v4.html` in a browser:
- `?world=hsk1&chapter=1` — Đồng lúa, Chương 1 (làng nhỏ) · `&chapter=5` —
  Chương 5 (làng lớn dần) · `&chapter=10` — Chương 10 (mùa vàng)
- `?world=hsk5` — Thành cổ lúc hoàng hôn · `?world=hsk79` — Địa ngục
- `&motion=off` — motion toggle OFF (static frame, animations stopped)

Open `mockup.html` in a browser with query params:
- `?world=hsk1` — Đồng lúa (rice fields) · `?world=hsk5` — Thành cổ lúc hoàng hôn
  (walled city at dusk) · `?world=hsk79` — Địa ngục (hell)
- `&motion=off` — motion toggle OFF (static frame, animations stopped)

Re-shoot: `bash shoot-mockups.sh` (headless Chromium, `--virtual-time-budget` advances
the CSS animations so the frames capture mid-motion).

## Screenshots

| File | Shows |
|---|---|
| `hsk1-1920.png` / `hsk1-390.png` | HSK 1 — Đồng lúa: blue sky, drifting clouds, sun, swaying rice, house at the road start. Mascot `wave` (brush in hand) at the current node Bài 2 with bubble "Bắt đầu thôi!". Bài 1 done (3★), Bài 2 current (preview 半年 bàn nián — the plan's verified first word of HSK 1 Bài 2), Bài 3–4 locked, Bài 5 gold-ring "Ải cuối chương". |
| `hsk1-1920-motion-frame2.png` | Same page ~6.5s later — pixel-diff vs `hsk1-1920.png` shows 424 sampled sky pixels changed: clouds actually drift (75–95s loops), rice sways. Motion proof. |
| `hsk1-off-1920.png` / `hsk1-off-390.png` | Motion toggle OFF: switch grey, state "Tắt", animations stopped, static frame remains (clouds/rice/house still visible, unmoving). |
| `hsk5-1920.png` / `hsk5-390.png` | HSK 5 — Thành cổ lúc hoàng hôn (Codex arc, plan §2.4): dusk gradient, twinkling stars, swaying lanterns with pulsing glow, tiered-roof city silhouette. Mascot `happy` at current node Bài 3, bubble "Cố lên!". Bài 1–2 done, Bài 3 current, Bài 4–5 locked, Bài 5 "Trùm chương". |
| `hsk79-1920.png` / `hsk79-390.png` | HSK 7–9 — Địa ngục: charcoal sky, ember glow, 8 rising embers, cracked ground, dark readability scrim behind the column. Mascot `thinking` at current node Bài 4, bubble "Tập trung…". Bài 1–3 done, Bài 4 current, Bài 5 gold-ring "Trùm cuối — Địa ngục". |

Common to all: floating app header, "Lộ trình học" title + world name, motion toggle
("Chuyển động nền", Bật/Tắt) in the Learn header row next to the HSK tabs, HSK tabs
(HSK 1–6, 7–9; levels without content dimmed), red unit banner, zig-zag road with
68px nodes (jade done / brand-red current with bob / slate locked), 0–3 gold stars,
unit-final gold ring. **The "Luyện phát âm" card is NOT shown** — removed per Lam's
2026-12-11 23:27 decision. Chinish red `#d9363e` stays the functional accent everywhere.

## Mascot (Lam's 23:29 requirement: "dựa theo linh vật của tôi nữa nhé")

Real brand assets from `public/brand/chinish/` on main (copied to `brand/chinish/`
in this folder — original red-scarf panda, PR #28). The panda is the character
travelling the road, standing at the current lesson node; its pose/expression
changes per world:

| World | Pose file | Why |
|---|---|---|
| HSK 1 Đồng lúa | `wave.svg` | Welcoming, calligraphy brush in hand — the journey starts at home |
| HSK 5 Hoàng hôn | `happy.svg` | Arms up, confident — mid-journey |
| HSK 7–9 Địa ngục | `thinking.svg` | Pensive, wary — focused before the final trial |

The old `learn-car` (small car on the current node) is **replaced by the panda** in
these mockups, per Lam's mascot instruction (the plan's §2.1 "car stays the
character" is superseded for the road marker; the slow-playback car icon inside
lessons is untouched).

**FLAG — pose that does not exist:** there is **no brave / determined / battle
pose** in the brand assets. The hell/boss moment (Bài 5 "Trùm cuối", level-clear)
currently reuses `thinking` (wary) on the road; `celebrate.svg` (arms raised,
sparkles) exists and fits the level-clear moment, but nothing fits a "facing the
boss" stance. If Lam wants a determined pose for hell/boss, that is a **new asset**
to commission — I did not draw a new character from scratch.

Other poses not used here: `empty.svg` (neutral idle), `celebrate.svg` (level-clear),
`launcher.svg` (logo only), 12 `avatar-*.svg` (profile avatars, not the traveller).

## What these mockups do NOT settle (plan §6.3 decisions still open)

- **Art form:** these are CSS/SVG scenery authored as code (plan v1 rule). Codex's
  illustrated raster backdrops under `public/learn/worlds/` still need Lam's call
  (producer / licence / pipeline).
- **Remove-bg exception (§4.4):** animated Learn backgrounds vs the in-flight
  remove-web-background rule — Option A (route-scoped exception), B (tints only),
  or C (defer). These mockups assume Option A.
- **HSK 7–9 sub-worlds:** one hell world (shown) vs three sub-worlds (7/8/9).
- **Motion persistence:** localStorage-only vs + account field; weak-device default.
- **HSK 3–7–9 content:** 983 lessons unbuilt — the HSK 5 / 7–9 mockups show
  hypothetical progress (no invented words; only HSK 1 shows a real word, 半年).
- **Difficulty v2** (per-level pass score, timers, lives): not shown; plan
  recommends deferring until after steps 1–4.
