import { Check, Lock, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { CSSProperties, ReactNode } from "react";
import { SpeakButton } from "./speak-button";
import type { getPath } from "@/server/path";
import {
  MAP_WAYPOINTS,
  ROAD_CHEVRONS,
  markerSrc,
  worldForLevel,
  type LearnWorld,
} from "@/lib/learn-worlds";

type Level = Awaited<ReturnType<typeof getPath>>["levels"][number];
type Unit = Level["units"][number];
type Lesson = Unit["lessons"][number];

const stars = (best: number | null) => (best == null ? 0 : best >= 1 ? 3 : best >= 0.9 ? 2 : best >= 0.8 ? 1 : 0);

/** Ambient motion per world: CSS-only, transform/opacity only, ≤7 particles. */
function WorldParticles({ world }: { world: LearnWorld }) {
  if (world.id === "rice") {
    return (
      <>
        <div className="learn-cloud-shadow learn-cloud-s1" aria-hidden />
        <div className="learn-cloud-shadow learn-cloud-s2" aria-hidden />
      </>
    );
  }
  if (world.id === "dusk") {
    const dots: [number, number, number][] = [
      [24, 16, 0],
      [52, 8, -1.2],
      [78, 30, -2],
      [12, 62, -0.6],
      [64, 76, -1.8],
      [88, 64, -2.6],
    ];
    return (
      <>
        {dots.map(([left, top, delay], i) => (
          <div
            key={i}
            className="learn-lantern-dot"
            style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${delay}s` }}
            aria-hidden
          />
        ))}
      </>
    );
  }
  const embers: [number, number, number, number][] = [
    [16, 9, 7, 0],
    [32, 6, 9, -3],
    [48, 11, 8, -5],
    [63, 7, 6.5, -2],
    [76, 10, 9.5, -6],
    [88, 6, 7.5, -1],
    [24, 5, 6, -7],
  ];
  return (
    <>
      {embers.map(([left, size, duration, delay], i) => (
        <div
          key={i}
          className="learn-ember"
          style={{ left: `${left}%`, width: size, height: size, animationDuration: `${duration}s`, animationDelay: `${delay}s` }}
          aria-hidden
        />
      ))}
    </>
  );
}

/** One top-down map panel: tile ground + world tint + ambient particles + content. */
function MapPanel({
  world,
  animate,
  testId,
  mascot,
  children,
}: {
  world: LearnWorld;
  animate?: boolean;
  testId?: string;
  mascot?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="learn-map" data-world={world.id} data-testid={testId ?? "learn-map"}>
      <div className="learn-map-bg" style={{ backgroundImage: `url(${world.map})` }} aria-hidden />
      {world.id === "dusk" && <div className="learn-dusk-tint" aria-hidden />}
      {world.id === "hell" && <div className="learn-hell-vignette" aria-hidden />}
      {animate && <WorldParticles world={world} />}
      <div className="learn-map-locs">{children}</div>
      {mascot}
      <div className="learn-compass" aria-hidden>
        <span>N</span>
      </div>
    </div>
  );
}

/** Mascot placement (mockup v3): right-half locations stand LEFT of the marker
 * (bubble flips left too); top-row locations stand BELOW the marker so the
 * panda is not clipped by the map's top edge. */
function mascotPlacement(waypoint: { x: number; y: number }): { style: CSSProperties; flip: boolean } {
  const flip = waypoint.x > 50;
  const topRow = waypoint.y < 25;
  const xOff = flip ? (topRow ? -12 : -7) : 7;
  const yOff = topRow ? 8 : -4;
  return { style: { left: `${waypoint.x + xOff}%`, top: `${waypoint.y + yOff}%` }, flip };
}

function LessonLocation({
  lesson,
  slot,
  world,
  label,
  place,
  statusText,
  boss,
  isFirstUnlocked,
  isLevelFinal,
  practiceWord,
}: {
  lesson: Lesson;
  slot: number;
  world: LearnWorld;
  label: string;
  place: string;
  statusText: string;
  boss: string | null;
  isFirstUnlocked: boolean;
  isLevelFinal: boolean;
  practiceWord: { simplified: string; pinyinMarks: string } | null;
}) {
  const waypoint = MAP_WAYPOINTS[slot]!;
  const s = stars(lesson.bestScore);
  const inner = (
    <>
      <span className="learn-loc-icon">
        <Image src={markerSrc(world, slot)} alt="" width={72} height={72} />
        <span className="learn-loc-num" aria-hidden>
          {lesson.index}
        </span>
      </span>
      {lesson.status === "completed" && (
        <span className="learn-loc-badge learn-loc-badge--done">
          <Check size={18} strokeWidth={3} />
        </span>
      )}
      {lesson.status === "locked" && (
        <span className="learn-loc-badge learn-loc-badge--locked">
          <Lock size={16} />
        </span>
      )}
      <span className="learn-loc-name">
        {label} <span className="learn-loc-place">· {place}</span>
      </span>
      <span className={`learn-loc-sub learn-loc-sub--${lesson.status}`}>{statusText}</span>
      {lesson.status === "completed" && (
        <span className="learn-loc-stars" aria-label={`${s}/3`} role="img">
          {[1, 2, 3].map((i) => (
            <Star key={i} size={12} className={i <= s ? "text-gold" : "text-line"} fill="currentColor" />
          ))}
        </span>
      )}
      {boss && <span className="learn-boss-tag">{boss}</span>}
      {isFirstUnlocked && practiceWord && (
        <span className="learn-loc-preview">
          {practiceWord.simplified} {practiceWord.pinyinMarks}
        </span>
      )}
    </>
  );
  const className = `learn-loc learn-loc--${lesson.status}${isFirstUnlocked ? " learn-loc--current" : ""}${boss ? " learn-loc--boss" : ""}${isLevelFinal ? " learn-loc--level-boss" : ""}`;
  const style = { left: `${waypoint.x}%`, top: `${waypoint.y}%` } as CSSProperties;
  const shared = {
    className,
    style,
    "data-status": lesson.status,
    "data-slot": slot,
    "data-testid": "lesson-node",
    "data-boss": boss ? "unit" : undefined,
    "data-level-boss": isLevelFinal || undefined,
  };
  if (lesson.status === "locked") {
    return <div {...shared}>{inner}</div>;
  }
  return (
    <Link
      href={`/learn/lesson/${lesson.id}`}
      aria-label={label}
      aria-current={isFirstUnlocked ? "step" : undefined}
      {...shared}
    >
      {inner}
    </Link>
  );
}

/** The unit road for one level: one map panel per unit (5 lessons = one map),
 * lessons as locations along ONE serpentine road in strict lesson order.
 * The panda replaces the old `learn-car` and stands at the current lesson.
 * The pronunciation card is NOT touched by this round (separate branch
 * fix/remove-pronunciation-card): its exact markup is kept, rendered after
 * the map panel of the unit that holds the first unlocked lesson. */
export async function LearnPath({
  level,
  practiceWord,
}: {
  level: Level;
  practiceWord: { simplified: string; pinyinMarks: string } | null;
}) {
  const t = await getTranslations("learn");
  const world = worldForLevel(level.level);
  const firstUnlockedId = level.units.flatMap((u) => u.lessons).find((l) => l.status === "unlocked")?.id;
  const animateUnitIndex = Math.max(
    0,
    level.units.findIndex((u) => u.lessons.some((l) => l.id === firstUnlockedId)),
  );
  const lastUnit = level.units[level.units.length - 1];

  return (
    <>
      {level.units.map((unit, unitIndex) => {
        const done = unit.lessons.filter((l) => l.status === "completed").length;
        const currentLesson = unit.lessons.find((l) => l.id === firstUnlockedId);
        const mascot = currentLesson ? (
          (() => {
            const slot = unit.lessons.indexOf(currentLesson);
            const { style, flip } = mascotPlacement(MAP_WAYPOINTS[slot]!);
            return (
              <div
                className={`learn-mascot${flip ? " learn-mascot--flip" : ""}`}
                style={style}
                data-testid="learn-mascot"
              >
                <Image src={world.mascot} alt="" width={96} height={96} />
                <span className="learn-bubble">{t(world.bubbleKey)}</span>
              </div>
            );
          })()
        ) : null;
        return (
          <section key={unit.id} aria-label={t("unit", { n: unit.index })}>
            <div
              className={`flex items-center justify-between rounded-2xl px-5 py-4 text-white ${unit.status === "locked" ? "bg-slate-400" : unit.status === "completed" ? "bg-jade" : "bg-brand"}`}
            >
              <div>
                <p className="text-xs font-semibold opacity-90">HSK {level.label}</p>
                <h2 className="text-lg font-extrabold">{t("unit", { n: unit.index })}</h2>
              </div>
              <span className="text-sm font-bold">{t("done", { done, total: unit.lessons.length })}</span>
            </div>
            <MapPanel world={world} animate={unitIndex === animateUnitIndex} mascot={mascot}>
              {unit.lessons.map((lesson, slot) => {
                const isUnitFinal = slot === unit.lessons.length - 1;
                return (
                  <LessonLocation
                    key={lesson.id}
                    lesson={lesson}
                    slot={slot}
                    world={world}
                    label={t("lesson", { n: lesson.index })}
                    place={t(world.placeKeys[slot]!)}
                    statusText={
                      lesson.status === "completed"
                        ? t("replay")
                        : lesson.status === "unlocked"
                          ? lesson.bestScore != null
                            ? t("resume")
                            : t("start")
                          : t("locked")
                    }
                    boss={isUnitFinal ? t(world.bossKey) : null}
                    isFirstUnlocked={lesson.id === firstUnlockedId}
                    isLevelFinal={unit === lastUnit && isUnitFinal}
                    practiceWord={practiceWord}
                  />
                );
              })}
              {ROAD_CHEVRONS.map((c, i) => (
                <span
                  key={i}
                  className="learn-road-chevron"
                  style={{
                    left: `${c.x}%`,
                    top: `${c.y}%`,
                    transform: `translate(-50%,-50%) rotate(${c.rot}deg)`,
                  }}
                  aria-hidden
                >
                  ›
                </span>
              ))}
            </MapPanel>
            {currentLesson && practiceWord && (
              <ul>
                <li className="flex justify-center px-3 py-2">
                  <div className="card flex w-full max-w-sm flex-wrap items-center justify-center gap-3 p-3">
                    <div className="flex flex-col items-center">
                      <span className="text-xs font-semibold text-muted">{t("practice")}</span>
                      <span className="text-lg font-semibold text-brand">{practiceWord.pinyinMarks}</span>
                    </div>
                    <SpeakButton text={practiceWord.simplified} allowSlow showText />
                  </div>
                </li>
              </ul>
            )}
          </section>
        );
      })}
      <div className="learn-legend">
        <span>
          <i className="learn-legend-dot learn-legend-dot--done" />
          {t("legendDone")}
        </span>
        <span>
          <i className="learn-legend-dot learn-legend-dot--current" />
          {t("legendCurrent")}
        </span>
        <span>
          <i className="learn-legend-dot learn-legend-dot--locked" />
          {t("locked")}
        </span>
        <span className="learn-legend-note">{t("routeNote")}</span>
      </div>
    </>
  );
}

/** Teaser for levels without path content (HSK 3–7–9, HSK 6): the world map
 * itself, with the coming-soon card over it — no lesson locations, no mascot. */
export async function WorldTeaser({ level }: { level: Level }) {
  const t = await getTranslations("learn");
  const world = worldForLevel(level.level);
  return (
    <MapPanel world={world} animate testId="learn-map-teaser">
      <div className="learn-teaser">
        <div className="card flex flex-col items-center gap-2 px-6 py-14 text-center">
          <Lock size={36} className="text-line" aria-hidden />
          <h2 className="text-lg font-bold">
            HSK {level.label} — {t("comingSoon")}
          </h2>
          <p className="text-sm text-muted">{t("comingSoonDesc")}</p>
        </div>
      </div>
    </MapPanel>
  );
}
