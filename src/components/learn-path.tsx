import { Car, Check, Lock, Star } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Fragment, type CSSProperties } from "react";
import { SpeakButton } from "./speak-button";
import type { getPath } from "@/server/path";

type Level = Awaited<ReturnType<typeof getPath>>["levels"][number];

const stars = (best: number | null) => (best == null ? 0 : best >= 1 ? 3 : best >= 0.9 ? 2 : best >= 0.8 ? 1 : 0);

// Five-position zig-zag, repeating across units so every unit starts and
// ends on the center line and the road continues into the next unit.
const SHIFTS = [0, 1, 0, -1, 0];

/** The unit road for one level. The car sits on the first unlocked stop,
 *  derived from rendered status only — after a saved pass it appears at
 *  the next unlocked stop, and it is absent when nothing is unlocked. */
export async function LearnPath({ level, practiceWord }: {
  level: Level; practiceWord: { simplified: string; pinyinMarks: string } | null;
}) {
  const t = await getTranslations("learn");
  const firstUnlockedId = level.units.flatMap((u) => u.lessons).find((l) => l.status === "unlocked")?.id;
  let n = 0;

  return (
    <>
      {level.units.map((unit) => {
        const done = unit.lessons.filter((l) => l.status === "completed").length;
        return (
          <section key={unit.id} aria-label={t("unit", { n: unit.index })}>
            <div className={`flex items-center justify-between rounded-2xl px-5 py-4 text-white ${unit.status === "locked" ? "bg-slate-400" : unit.status === "completed" ? "bg-jade" : "bg-brand"}`}>
              <div>
                <p className="text-xs font-semibold opacity-90">HSK {level.label}</p>
                <h2 className="text-lg font-extrabold">{t("unit", { n: unit.index })}</h2>
              </div>
              <span className="text-sm font-bold">{t("done", { done, total: unit.lessons.length })}</span>
            </div>
            <ol className="learn-road">
              {unit.lessons.map((lesson) => {
                const shift = SHIFTS[n % SHIFTS.length]!;
                // One sparse shrub every fourth row, on the side away from the node.
                const shrubSide = n % 4 === 3 ? (shift >= 0 ? "left" : "right") : null;
                n++;
                const label = t("lesson", { n: lesson.index });
                const s = stars(lesson.bestScore);
                const isFirstUnlocked = lesson.id === firstUnlockedId;
                const base = "relative flex h-[68px] w-[68px] items-center justify-center rounded-full text-white";
                return (
                  <Fragment key={lesson.id}>
                  <li
                    className={`learn-row ${shift !== 0 ? `learn-row--shifted learn-row--${shift > 0 ? "right" : "left"}` : ""}`}
                    style={{ "--shift": shift } as CSSProperties}
                    data-status={lesson.status}
                    data-testid="lesson-node"
                  >
                    {shrubSide && <span className={`learn-shrub learn-shrub--${shrubSide}`} aria-hidden />}
                    <div className="learn-node-wrap">
                      {lesson.status === "locked" ? (
                        <span className={`${base} bg-slate-300 shadow-[0_5px_0_#94a3b8]`} role="img" aria-label={`${label}: ${t("locked")}`}><Lock size={26} /></span>
                      ) : (
                        <Link
                          href={`/learn/lesson/${lesson.id}`}
                          aria-label={label}
                          aria-current={isFirstUnlocked ? "step" : undefined}
                          className={`${base} transition active:translate-y-1 active:shadow-none ${lesson.status === "completed"
                            ? "bg-jade shadow-[0_5px_0_var(--color-jade-dark)]"
                            : isFirstUnlocked
                              ? "animate-rise bg-brand shadow-[0_5px_0_var(--color-brand-dark)]"
                              : "animate-bob bg-brand shadow-[0_5px_0_var(--color-brand-dark)]"}`}
                        >
                          {lesson.status === "completed" ? <Check size={30} strokeWidth={3} /> : <Star size={28} fill="currentColor" />}
                          {isFirstUnlocked && <Car size={26} className="learn-car" aria-hidden data-testid="learn-car" />}
                        </Link>
                      )}
                      <span className="text-xs font-semibold text-muted">{label}</span>
                      {lesson.status === "locked" && <span className="text-xs text-muted">{t("locked")}</span>}
                      {lesson.status === "unlocked" && <span className="text-xs font-semibold text-brand">{lesson.bestScore != null ? t("resume") : t("start")}</span>}
                      {lesson.status === "completed" && (
                        <>
                          <span className="text-xs font-semibold text-jade-dark">{t("replay")}</span>
                          <span className="flex gap-0.5" aria-label={`${s}/3`} role="img">
                            {[1, 2, 3].map((i) => <Star key={i} size={12} className={i <= s ? "text-gold" : "text-line"} fill="currentColor" />)}
                          </span>
                        </>
                      )}
                    </div>
                  </li>
                  {isFirstUnlocked && practiceWord && (
                    <li className="flex justify-center px-3 py-2">
                      <div className="card flex w-full max-w-sm flex-wrap items-center justify-center gap-3 p-3">
                        <div className="flex flex-col items-center">
                          <span className="text-xs font-semibold text-muted">{t("practice")}</span>
                          <span className="text-lg font-semibold text-brand">{practiceWord.pinyinMarks}</span>
                        </div>
                        <SpeakButton text={practiceWord.simplified} allowSlow showText />
                      </div>
                    </li>
                  )}
                  </Fragment>
                );
              })}
            </ol>
          </section>
        );
      })}
    </>
  );
}
