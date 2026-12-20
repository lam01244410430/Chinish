import { Check, Lock, Play, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { CSSProperties } from "react";
import { getLearnScenario, LEARN_SCENARIO_ACTS } from "@/lib/learn-scenarios";
import { getLearnWorld } from "@/lib/learn-worlds";
import type { getPath } from "@/server/path";

type Level = Awaited<ReturnType<typeof getPath>>["levels"][number];

const desktopOffsets = [0, 230, 28, -230, -14];
const tabletOffsets = [0, 150, -8, -150, 4];
const mobileOffsets = [0, 52, -6, -52, 4];
const horizontalLanes = [50, 64, 50, 38, 50];
const desktopRowHeight = 112;
const mobileRowHeight = 88;

const villages = ["house-blue", "field", "well", "gate", "barn"];
const city = ["sign", "crates", "house-red", "gate", "house-blue"];
const dungeon = ["skull", "torch", "cave", "portcullis", "monster"];

function terrainFor(level: number, chapter: number) {
  if (level === 1) {
    const strip = chapter < 5 ? "sparse" : chapter < 9 ? "growing" : "golden";
    const tint = chapter >= 8 ? "golden" : chapter >= 4 ? "warm" : "";
    return { strip: `hsk1-${strip}`, tint };
  }
  if (level === 2) return { strip: "hsk1-golden", tint: "golden" };
  if (level === 4) return { strip: "hsk5", tint: "violet" };
  if (level === 5) return { strip: "hsk5", tint: "dusk" };
  if (level === 7) return { strip: "hsk79", tint: "hell" };
  return null;
}

function guideFor(level: number, chapter: number) {
  if (level === 1) {
    if (chapter === 10) return { pose: "celebrate", bubble: "finish" } as const;
    if (chapter >= 5) return { pose: "happy", bubble: "next" } as const;
    return { pose: "wave", bubble: "start" } as const;
  }
  if (level === 5) return { pose: "happy", bubble: "city" } as const;
  if (level === 7) return { pose: "thinking", bubble: "dungeon" } as const;
  return null;
}

type RoadPoint = { x: number; y: number };

function smoothPath(points: RoadPoint[]) {
  if (points.length === 1) {
    const point = points[0]!;
    return `M ${point.x} ${point.y} l 0.1 0`;
  }
  return points.map((point, i) => {
    if (i === 0) return `M ${point.x} ${point.y}`;
    const start = points[i - 1]!;
    const before = points[i - 2] ?? start;
    const after = points[i + 1] ?? point;
    // Cubic Bézier control points for the Catmull-Rom segment.
    const c1 = [start.x + (point.x - before.x) / 6, start.y + (point.y - before.y) / 6];
    const c2 = [point.x - (after.x - start.x) / 6, point.y - (after.y - start.y) / 6];
    return `C ${c1.join(" ")} ${c2.join(" ")} ${point.x} ${point.y}`;
  }).join(" ");
}

function roadPath(offsets: number[], rowHeight: number, count: number) {
  return smoothPath(Array.from({ length: count }, (_, i) => ({
    x: offsets[i % offsets.length]!,
    y: (i + 0.5) * rowHeight,
  })));
}

function horizontalRoadPath(count: number) {
  const nodes = Array.from({ length: count }, (_, i) => ({
    x: ((i + 0.5) / count) * 100,
    y: horizontalLanes[i % horizontalLanes.length]!,
  }));
  return smoothPath([{ x: 0, y: 50 }, ...nodes, { x: 100, y: 50 }]);
}

export async function LearnPath({ level, firstUnlockedId, practiceWord }: {
  level: Level;
  firstUnlockedId?: string;
  practiceWord: { simplified: string; pinyinMarks: string } | null;
}) {
  const t = await getTranslations("learn");
  const chapters = level.units;
  const allLessons = chapters.flatMap((chapter) => chapter.lessons);
  const currentIndex = allLessons.findIndex((lesson) => lesson.id === firstUnlockedId);
  const nextLessonId = currentIndex === -1 ? undefined : allLessons[currentIndex + 1]?.id;
  const currentChapter = chapters.find((chapter) => chapter.lessons.some((lesson) => lesson.id === firstUnlockedId));
  const world = level.level === 1 ? "village" : level.level === 5 ? "city" : level.level === 7 ? "dungeon" : null;
  const footer = await getTranslations("dictionaryHome");
  const scenario = getLearnScenario(level.level);
  const scenarioKey = `scenarios.levels.${level.level}`;
  const visualWorld = getLearnWorld(level.level);
  const doneCount = allLessons.filter((lesson) => lesson.status === "completed").length;
  const next = chapters.flatMap((chapter) => chapter.lessons.map((lesson) => ({ chapter, lesson })))
    .find(({ lesson }) => lesson.id === firstUnlockedId);
  const hasPath = allLessons.length > 0;
  const allLocked = hasPath && allLessons.every((lesson) => lesson.status === "locked");

  return (
    <>
      <section className="learn-scenario" data-tone={scenario.tone} data-planned={!hasPath || undefined} aria-labelledby="learn-scenario-title">
        <div className="learn-scenario-head">
          <div>
            <span>{t("scenarioLabel")}</span>
            <h2 id="learn-scenario-title">{t(`${scenarioKey}.title`)}</h2>
          </div>
          <strong>{hasPath ? t("scenarioProgress", { done: doneCount, total: allLessons.length, pct: level.progressPct }) : t("scenarioPlanned")}</strong>
        </div>
        <p className="learn-scenario-mission">{t(`${scenarioKey}.mission`)}</p>
        {allLocked && <p className="learn-scenario-lock">{t("scenarioLocked")}</p>}
        <div className="learn-scenario-body">
          <ol>
            {LEARN_SCENARIO_ACTS.map((act, index) => {
              const Icon = scenario.icons[act];
              return (
                <li key={act}>
                  <span className="learn-scenario-icon" aria-hidden><Icon size={18} /></span>
                  <div>
                    <span>{t("scenarioStep", { n: index + 1 })}</span>
                    <strong>{t(`${scenarioKey}.acts.${act}.title`)}</strong>
                    <p>{t(`${scenarioKey}.acts.${act}.text`)}</p>
                  </div>
                </li>
              );
            })}
          </ol>
          {next && (
            <Link className="learn-scenario-next" href={`/learn/lesson/${next.lesson.id}`} prefetch={false}>
              <span>{t("scenarioNext")}</span>
              <strong>{t("scenarioNextLesson", { unit: next.chapter.index, lesson: next.lesson.index })}</strong>
            </Link>
          )}
        </div>
        {hasPath && (
          <div className="learn-scenario-progress" aria-hidden>
            <span style={{ width: `${level.progressPct}%` }} />
          </div>
        )}
      </section>
      <div className="learn-chapter-track" data-testid="learn-chapter-track">
      {chapters.map((chapter) => {
        const index = chapter.index;
        const isCurrent = chapter === currentChapter;
        const done = chapter.lessons.filter((lesson) => lesson.status === "completed").length;
        const terrain = terrainFor(level.level, index);
        const places = level.level <= 2 ? villages : level.level <= 6 ? city : dungeon;
        const guide = isCurrent ? guideFor(level.level, index) : null;
        const title = t("unit", { n: index });
        const lessonCount = chapter.lessons.length;

        return (
          <section key={chapter.id} className="learn-chapter" data-chapter={index} aria-label={title} tabIndex={-1}>
            <div className="learn-chapter-inner">
              <div className="learn-chapter-banner" data-testid="chapter-banner" data-current={isCurrent || undefined}>
                <h2>{title}</h2>
                <span>{t("done", { done, total: chapter.lessons.length })}</span>
              </div>
              <div className="learn-chapter-path" data-paper={!terrain || undefined} data-tone={scenario.tone} data-world-particle={visualWorld.particle} style={{
                "--lesson-count": lessonCount,
                "--desktop-row-height": `${desktopRowHeight}px`,
                "--mobile-row-height": `${mobileRowHeight}px`,
              } as CSSProperties}>
                {terrain && (
                  <div aria-hidden className="learn-terrain" data-testid="chapter-terrain" data-tint={terrain.tint}
                    style={{ backgroundImage: `url("/learn/strips/strip-v5-1-${terrain.strip}-open.png")` }}
                  />
                )}
                <div aria-hidden className="learn-connector">
                  <svg className="learn-road-vertical-svg" width="100%" height="100%">
                    <g>
                      <g className="learn-road-desktop">
                        <path className="learn-road-base" d={roadPath(desktopOffsets, desktopRowHeight, lessonCount)} />
                        <path className="learn-road-line" d={roadPath(desktopOffsets, desktopRowHeight, lessonCount)} />
                      </g>
                      <g className="learn-road-tablet">
                        <path className="learn-road-base" d={roadPath(tabletOffsets, desktopRowHeight, lessonCount)} />
                        <path className="learn-road-line" d={roadPath(tabletOffsets, desktopRowHeight, lessonCount)} />
                      </g>
                      <g className="learn-road-mobile">
                        <path className="learn-road-base" d={roadPath(mobileOffsets, mobileRowHeight, lessonCount)} />
                        <path className="learn-road-line" d={roadPath(mobileOffsets, mobileRowHeight, lessonCount)} />
                      </g>
                    </g>
                  </svg>
                  <svg className="learn-road-horizontal-svg" viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%">
                    <path className="learn-road-base" vectorEffect="non-scaling-stroke" d={horizontalRoadPath(lessonCount)} />
                    <path className="learn-road-line" vectorEffect="non-scaling-stroke" d={horizontalRoadPath(lessonCount)} />
                  </svg>
                </div>
                <ol>
                  {chapter.lessons.map((lesson, row) => {
                    const current = lesson.id === firstUnlockedId;
                    const next = lesson.id === nextLessonId;
                    const locked = lesson.status === "locked";
                    const completed = lesson.status === "completed";
                    const label = t("lesson", { n: lesson.index });
                    const marker = places?.[row];
                    const isBoss = Boolean(marker && world) && row === 4;
                    const boss = !locked && isBoss
                      ? t(`boss.${world === "village" ? (index === 10 ? "hsk1" : "chapter") : world}`)
                      : null;
                    const place = !locked && marker && world ? t(`places.${world}_${row + 1}`) : null;
                    const stars = starsFor(lesson.bestScore);
                    const Badge = completed ? Check : locked ? Lock : current ? Play : Star;
                    const body = (
                      <>
                        {marker
                          ? <Image unoptimized src={`/learn/markers/marker-${marker}.png`} alt="" width={44} height={44} />
                          : <Badge size={22} aria-hidden />}
                        <span className="learn-node-number" aria-hidden>{lesson.index}</span>
                        <span className="learn-node-badge" aria-hidden>
                          <Badge size={15} strokeWidth={locked ? 2.6 : 3} fill={!locked && !completed ? "currentColor" : "none"} />
                        </span>
                      </>
                    );
                    const direction = desktopOffsets[row % desktopOffsets.length]! > 0 ? -1 : 1;
                    const horizontalX = ((row + 0.5) / lessonCount) * 100;
                    const horizontalY = horizontalLanes[row % horizontalLanes.length]!;
                    return (
                      <li key={lesson.id} className="learn-node" data-testid="lesson-node" data-status={lesson.status}
                        data-focus={current ? "current" : next ? "next" : undefined} data-boss={isBoss || undefined}
                        data-lane={horizontalY > 52 ? "low" : "high"} style={{
                          "--row": row + 0.5,
                          "--offset-desktop": `${desktopOffsets[row % desktopOffsets.length]}px`,
                          "--offset-tablet": `${tabletOffsets[row % tabletOffsets.length]}px`,
                          "--offset-mobile": `${mobileOffsets[row % mobileOffsets.length]}px`,
                          "--horizontal-x": `${horizontalX}%`,
                          "--horizontal-y": `${horizontalY}%`,
                        } as CSSProperties}>
                        {locked ? (
                          <span className="learn-node-circle" role="img" aria-label={`${label}, ${t("locked")}`}>{body}</span>
                        ) : (
                          <Link href={`/learn/lesson/${lesson.id}`} className="learn-node-circle"
                            aria-label={label} aria-current={current ? "step" : undefined} prefetch={false}>{body}</Link>
                        )}
                        <span className={locked ? "sr-only" : "learn-node-label"}>{label}{place && <span className="learn-node-place"> · {place}</span>}</span>
                        {next && <span className="learn-node-label">{t("nextLesson")}</span>}
                        <span className="sr-only">
                          {locked ? t("locked") : completed ? t("replay") : lesson.bestScore == null ? t("start") : t("resume")}
                        </span>
                        {completed && stars > 0 && (
                          <span className="learn-node-stars" role="img" aria-label={`${stars}/3`}>
                            {Array.from({ length: stars }, (_, i) => <Star key={i} size={13} fill="currentColor" aria-hidden />)}
                          </span>
                        )}
                        {boss && <span className="learn-boss-tag">{boss}</span>}
                        {current && practiceWord && (
                          <span className="learn-node-preview"><span lang="zh" className="hanzi">{practiceWord.simplified}</span> {practiceWord.pinyinMarks}</span>
                        )}
                        {current && guide && (
                          <>
                            <Image unoptimized src={`/learn/panda/${guide.pose}.svg`} alt={t("panda")}
                              className="learn-panda" data-testid="learn-panda" width={72} height={72}
                              style={{ "--panda-x": `${direction * 118}px` } as CSSProperties} />
                            <span className="sr-only">{t(`guide.${guide.bubble}`)}</span>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          </section>
        );
      })}
      </div>
      {hasPath && (
        <div className="learn-legend">
          <span data-status="completed">{t("legendDone")}</span>
          <span data-status="unlocked">{t("legendCurrent")}</span>
          <span data-status="locked">{t("locked")}</span>
        </div>
      )}
      <footer className="learn-footer">{footer("footerAttribution")}</footer>
    </>
  );
}

function starsFor(score: number | null) {
  if (score == null) return 0;
  return score >= 1 ? 3 : score >= 0.9 ? 2 : score >= 0.8 ? 1 : 0;
}
