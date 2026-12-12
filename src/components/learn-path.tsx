import { Check, Lock, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { CSSProperties } from "react";
import type { getPath } from "@/server/path";

type Level = Awaited<ReturnType<typeof getPath>>["levels"][number];
type Lesson = Level["units"][number]["lessons"][number];

const desktopOffsets = [0, 78, -8, -78, 6];
const mobileOffsets = [0, 52, -6, -52, 4];

const villages = ["house-blue", "field", "well", "gate", "barn"];
const city = ["sign", "crates", "house-red", "gate", "house-blue"];
const dungeon = ["skull", "torch", "cave", "portcullis", "monster"];

function terrainFor(level: number, chapter: number) {
  if (level === 5) return { strip: "hsk5", tint: "dusk" };
  if (level === 7) return { strip: "hsk79", tint: "hell" };
  if (level !== 1) return null;

  const strip = chapter < 5 ? "sparse" : chapter < 9 ? "growing" : "golden";
  const tint = chapter >= 8 ? "golden" : chapter >= 4 ? "warm" : "";
  return { strip: `hsk1-${strip}`, tint };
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

function roadPath(offsets: number[], rowHeight: number, count: number) {
  const points = offsets.slice(0, count).map((x, i) => ({ x, y: (i + 0.5) * rowHeight }));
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

function displayChapters(level: Level) {
  if (level.units.length) return level.units;
  return Array.from({ length: 3 }, (_, chapter) => ({
    id: `preview-${chapter + 1}`,
    index: chapter + 1,
    lessons: Array.from({ length: 5 }, (_, i): Lesson => ({
      id: `preview-${chapter + 1}-${i + 1}`,
      index: i + 1,
      status: "locked",
      bestScore: null,
    })),
  }));
}

export async function LearnPath({ level, firstUnlockedId, practiceWord }: {
  level: Level;
  firstUnlockedId?: string;
  practiceWord: { simplified: string; pinyinMarks: string } | null;
}) {
  const t = await getTranslations("learn");
  const chapters = displayChapters(level);
  const currentChapter = chapters.find((chapter) => chapter.lessons.some((lesson) => lesson.id === firstUnlockedId));
  const world = level.level === 1 ? "village" : level.level === 5 ? "city" : level.level === 7 ? "dungeon" : null;
  const footer = await getTranslations("dictionaryHome");

  return (
    <>
      {!level.playable && (
        <div className="learn-world-note" data-structure={!world || undefined}>
          <strong>{t("comingSoon")}</strong>
          {!world && <span>{t("worldStructure")}</span>}
        </div>
      )}
      {chapters.map((chapter) => {
        const index = chapter.index;
        const isCurrent = chapter === currentChapter;
        const done = chapter.lessons.filter((lesson) => lesson.status === "completed").length;
        const terrain = terrainFor(level.level, index);
        const places = world === "village" && (isCurrent || done === chapter.lessons.length) ? villages
          : world === "city" && index === 1 ? city
          : world === "dungeon" && index === 1 ? dungeon : null;
        const guide = isCurrent ? guideFor(level.level, index) : null;
        const title = t("unit", { n: index });

        return (
          <section key={chapter.id} className="learn-chapter" data-chapter={index} aria-label={title}>
            {terrain && <span className="learn-side-cloud" aria-hidden />}
            <div className="learn-chapter-inner">
              <div className="learn-chapter-banner" data-testid="chapter-banner" data-current={isCurrent || undefined}>
                <div>
                  <p>{`HSK ${level.label.replace("-", "–")}`}</p>
                  <h2>{title}</h2>
                </div>
                <span>{t("done", { done, total: chapter.lessons.length })}</span>
              </div>
              <div className="learn-chapter-path" data-paper={!terrain || undefined} style={{
                "--lesson-count": chapter.lessons.length,
              } as CSSProperties}>
                {terrain && (
                  <div aria-hidden className="learn-terrain" data-testid="chapter-terrain" data-tint={terrain.tint}
                    style={{ backgroundImage: `url("/learn/strips/strip-v5-1-${terrain.strip}.png")` }}
                  />
                )}
                <div aria-hidden className="learn-connector">
                  <svg width="100%" height="100%">
                    <g>
                      <path className="learn-road-desktop" d={roadPath(desktopOffsets, 124, chapter.lessons.length)} />
                      <path className="learn-road-mobile" d={roadPath(mobileOffsets, 104, chapter.lessons.length)} />
                    </g>
                  </svg>
                </div>
                <ol>
                  {chapter.lessons.map((lesson, row) => {
                    const current = lesson.id === firstUnlockedId;
                    const locked = lesson.status === "locked";
                    const completed = lesson.status === "completed";
                    const label = t("lesson", { n: lesson.index });
                    const marker = places?.[row];
                    const isBoss = Boolean(marker) && row === 4;
                    const boss = !locked && isBoss
                      ? t(`boss.${world === "village" ? (index === 10 ? "hsk1" : "chapter") : world}`)
                      : null;
                    const place = !locked && marker && world ? t(`places.${world}_${row + 1}`) : null;
                    const stars = starsFor(lesson.bestScore);
                    const Badge = completed ? Check : locked ? Lock : Star;
                    const body = (
                      <>
                        {!locked && marker ? <Image unoptimized src={`/learn/markers/marker-${marker}.png`} alt="" width={44} height={44} />
                          : <Badge size={24} aria-hidden />}
                        <span className="learn-node-number" aria-hidden>{lesson.index}</span>
                        <span className="learn-node-badge" aria-hidden>
                          <Badge size={15} strokeWidth={locked ? 2.6 : 3} fill={lesson.status === "unlocked" ? "currentColor" : "none"} />
                        </span>
                      </>
                    );
                    const direction = desktopOffsets[row]! > 0 ? -1 : 1;
                    return (
                      <li key={lesson.id} className="learn-node" data-testid="lesson-node" data-status={lesson.status}
                        data-boss={isBoss || undefined} style={{
                          "--row": row + 0.5,
                          "--offset-desktop": `${desktopOffsets[row]}px`,
                          "--offset-mobile": `${mobileOffsets[row]}px`,
                        } as CSSProperties}>
                        {locked ? (
                          <span className="learn-node-circle" role="img" aria-label={`${label}, ${t("locked")}`}>{body}</span>
                        ) : (
                          <Link href={`/learn/lesson/${lesson.id}`} className="learn-node-circle"
                            aria-label={label} aria-current={current ? "step" : undefined} prefetch={false}>{body}</Link>
                        )}
                        <span className="learn-node-label">{label}{place && <span className="learn-node-place"> · {place}</span>}</span>
                        <span className="learn-node-status">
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
                            <span className="learn-panda-bubble" style={{ "--bubble-x": `${direction * 174}px` } as CSSProperties}>
                              {t(`guide.${guide.bubble}`)}
                            </span>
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
      <div className="learn-legend">
        <span data-status="completed">{t("legendDone")}</span>
        <span data-status="unlocked">{t("legendCurrent")}</span>
        <span data-status="locked">{t("locked")}</span>
        <span className="learn-legend-note">{t("legendNote")}</span>
      </div>
      <footer className="learn-footer">{footer("footerAttribution")}</footer>
    </>
  );
}

function starsFor(score: number | null) {
  if (score == null) return 0;
  return score >= 1 ? 3 : score >= 0.9 ? 2 : score >= 0.8 ? 1 : 0;
}
