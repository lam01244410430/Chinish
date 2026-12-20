"use client";

import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowDown, ArrowDownUp, ArrowLeftRight, ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { saveLearnMotion } from "@/app/learn/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { LearnWorldBackdrop } from "./learn-world-backdrop";

gsap.registerPlugin(useGSAP, ScrollTrigger);

type Orientation = "vertical" | "horizontal";

export function LearnMap({ userId, level, motionPreference, chapterNumbers, tabs, children }: {
  userId: string;
  level: number;
  motionPreference: boolean | null;
  chapterNumbers: number[];
  tabs: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("learn");
  const motionStorageKey = `chinish:learn:motion:${userId}`;
  const orientationStorageKey = `chinish:learn:orientation:${userId}`;
  const [motionOff, setMotionOff] = useState(motionPreference);
  const [orientation, setOrientation] = useState<Orientation>("horizontal");
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [activeChapter, setActiveChapter] = useState(chapterNumbers[0] ?? 1);
  const [pendingChapter, setPendingChapter] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const usesChapterPicker = chapterNumbers.length > 12 || orientation === "horizontal";
  const firstChapter = chapterNumbers[0] ?? 1;
  const previousLevel = useRef(level);
  const activeChapterIndex = Math.max(0, chapterNumbers.indexOf(activeChapter));

  useLayoutEffect(() => {
    let local = null;
    try {
      local = localStorage.getItem(motionStorageKey);
    } catch {
      // The account preference still works with browser storage blocked.
    }
    setMotionOff(motionPreference ?? (local == null ? matchMedia("(prefers-reduced-motion: reduce)").matches : local === "off"));
  }, [motionPreference, motionStorageKey]);

  useLayoutEffect(() => {
    let local = null;
    try {
      local = localStorage.getItem(orientationStorageKey);
    } catch {
      // The default responsive orientation still works with browser storage blocked.
    }
    if (local === "vertical" || local === "horizontal") setOrientation(local);
    else setOrientation(matchMedia("(max-width: 720px)").matches ? "vertical" : "horizontal");
  }, [orientationStorageKey]);

  useLayoutEffect(() => {
    if (previousLevel.current === level) return;
    previousLevel.current = level;
    setActiveChapter(firstChapter);
    root.current?.querySelector<HTMLElement>(".learn-chapter-track")?.scrollTo({ left: 0, behavior: "instant" });
  }, [level, firstChapter]);

  useGSAP(() => {
    if (motionOff !== false || !root.current) return;
    const chapters = Array.from(root.current.querySelectorAll<HTMLElement>(".learn-chapter"));
    const inners = chapters.map((chapter) => chapter.querySelector(".learn-chapter-inner")!);
    const hint = root.current.querySelector(".learn-scroll-hint");
    const strip = root.current.querySelector(".learn-world-strip");

    if (strip) {
      gsap.to(strip, {
        yPercent: 7,
        ease: "none",
        scrollTrigger: { trigger: root.current, start: "top top", end: "bottom top", scrub: true },
      });
    }

    if (orientation === "horizontal") {
      ScrollTrigger.refresh();
      return;
    }

    for (let i = 1; i < chapters.length; i++) {
      const transition = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: { trigger: chapters[i], start: "top bottom", end: "top top", scrub: true },
      });
      // On tall viewports adjacent boundaries overlap. Give each boundary
      // its own values so the chapter's two transitions do not overwrite each other.
      transition
        .fromTo(inners[i]!, { "--enter-y": "60px", "--enter-opacity": 0.3 }, { "--enter-y": "0px", "--enter-opacity": 1 }, 0)
        .fromTo(inners[i - 1]!, { "--exit-y": "0px", "--exit-opacity": 1 }, { "--exit-y": "-40px", "--exit-opacity": 0.4 }, 0);

      if (i === 1 && hint) transition.to(hint, { opacity: 0 }, 0);
    }
    ScrollTrigger.refresh();
    // Orientation changes animate chapter heights; refresh again when that layout settles.
    gsap.delayedCall(0.55, () => ScrollTrigger.refresh());
  }, { scope: root, dependencies: [motionOff, orientation, level], revertOnUpdate: true });

  useLayoutEffect(() => {
    const nav = root.current?.querySelector<HTMLElement>(".learn-chapter-dots");
    const active = nav?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!nav || !active) return;
    nav.scrollLeft += active.getBoundingClientRect().left - nav.getBoundingClientRect().left
      - (nav.clientWidth - active.clientWidth) / 2;
  }, [activeChapter]);

  useLayoutEffect(() => {
    if (!root.current) return;
    const chapters = Array.from(root.current.querySelectorAll<HTMLElement>(".learn-chapter"));
    const track = root.current.querySelector<HTMLElement>(".learn-chapter-track");
    const tabsElement = root.current.querySelector<HTMLElement>(".learn-world-tabs");
    const selectedTab = tabsElement?.querySelector('[aria-current="page"]');
    if (tabsElement && selectedTab) {
      tabsElement.scrollLeft += selectedTab.getBoundingClientRect().left - tabsElement.getBoundingClientRect().left
        - (tabsElement.clientWidth - selectedTab.getBoundingClientRect().width) / 2;
    }

    let frame = 0;
    const updateChapter = () => {
      frame = 0;
      if (!chapters.length) return;
      let active = chapters[0];
      if (orientation === "horizontal" && track) {
        const middle = track.getBoundingClientRect().left + track.clientWidth / 2;
        for (const chapter of chapters) {
          if (chapter.getBoundingClientRect().left > middle) break;
          active = chapter;
        }
        if (track.scrollLeft + track.clientWidth >= track.scrollWidth - 2) active = chapters[chapters.length - 1];
      } else {
        const middle = window.innerHeight / 2;
        for (const chapter of chapters) {
          if (chapter.getBoundingClientRect().top > middle) break;
          active = chapter;
        }
        const atPageEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
        if (atPageEnd) active = chapters[chapters.length - 1];
      }
      if (active) setActiveChapter(Number(active.dataset.chapter));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(updateChapter);
    };

    updateChapter();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    track?.addEventListener("scroll", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      track?.removeEventListener("scroll", schedule);
    };
  }, [orientation, level]);

  useLayoutEffect(() => {
    if (orientation !== "horizontal" || !root.current) return;
    const track = root.current.querySelector<HTMLElement>(".learn-chapter-track");
    if (!track) return;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const trackRect = track.getBoundingClientRect();
      if (trackRect.top < 0 || trackRect.bottom > window.innerHeight) return;
      const maxScroll = track.scrollWidth - track.clientWidth;
      const atStart = track.scrollLeft <= 0;
      const atEnd = track.scrollLeft >= maxScroll - 1;
      if ((event.deltaY < 0 && atStart) || (event.deltaY > 0 && atEnd)) return;
      event.preventDefault();
      track.scrollLeft += event.deltaY;
    };
    track.addEventListener("wheel", onWheel, { passive: false });
    return () => track.removeEventListener("wheel", onWheel);
  }, [orientation, level]);

  async function toggleMotion() {
    if (motionOff == null || saving) return;

    const next = !motionOff;
    let previousLocal = null;
    try {
      previousLocal = localStorage.getItem(motionStorageKey);
      localStorage.setItem(motionStorageKey, next ? "off" : "on");
    } catch {
      // Saving to the account does not require browser storage.
    }
    setMotionOff(next);
    setSaving(true);
    setSaveFailed(false);
    try {
      if (await saveLearnMotion(next)) return;
    } catch {
      // Restore the last preference if the account update fails.
    } finally {
      setSaving(false);
    }
    setMotionOff(motionOff);
    setSaveFailed(true);
    try {
      if (previousLocal == null) localStorage.removeItem(motionStorageKey);
      else localStorage.setItem(motionStorageKey, previousLocal);
    } catch {
      // The previous setting is already restored in the interface.
    }
  }

  function chooseOrientation(next: Orientation) {
    setOrientation(next);
    try {
      localStorage.setItem(orientationStorageKey, next);
    } catch {
      // Orientation is still applied for this session.
    }
  }

  function goToChapter(chapter: number) {
    const target = root.current?.querySelector<HTMLElement>(`[data-chapter="${chapter}"]`);
    if (!target) return;
    setActiveChapter(chapter);
    target.focus({ preventScroll: true });
    const behavior = motionOff === false ? "smooth" : "instant";
    if (orientation === "horizontal") {
      const track = root.current?.querySelector<HTMLElement>(".learn-chapter-track");
      if (!track) return;
      const targetRect = target.getBoundingClientRect();
      const trackRect = track.getBoundingClientRect();
      const centered = track.scrollLeft + targetRect.left - trackRect.left - (track.clientWidth - targetRect.width) / 2;
      track.scrollIntoView({ block: "nearest", inline: "nearest", behavior });
      track.scrollTo({ left: centered, behavior });
      return;
    }
    target.scrollIntoView({ block: "start", behavior });
  }

  function submitPendingChapter() {
    if (!pendingChapter) return;
    goToChapter(Number(pendingChapter));
    setPendingChapter("");
  }

  return (
    <div className="learn-map" ref={root} data-motion={motionOff === false ? "on" : "off"} data-orientation={orientation}
      data-chapter-nav={usesChapterPicker ? "picker" : "dots"} data-level={level}>
      <LearnWorldBackdrop level={level} />

      <div className="learn-map-shell">
        <Card className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-3 sm:px-5">
          <h1 className="text-ds-title font-extrabold sm:text-ds-display">{t("title")}</h1>
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-4">
            <div className="inline-flex gap-1 rounded-ds-control bg-ds-paper p-1" role="group" aria-label={t("mapOrientationLabel")}>
              <Button size="sm" variant={orientation === "vertical" ? "primary" : "ghost"} aria-label={t("orientationVertical")} aria-pressed={orientation === "vertical"} onClick={() => chooseOrientation("vertical")}>
                <ArrowDownUp size={17} aria-hidden /><span className="hidden sm:inline">{t("orientationVertical")}</span>
              </Button>
              <Button size="sm" variant={orientation === "horizontal" ? "primary" : "ghost"} aria-label={t("orientationHorizontal")} aria-pressed={orientation === "horizontal"} onClick={() => chooseOrientation("horizontal")}>
                <ArrowLeftRight size={17} aria-hidden /><span className="hidden sm:inline">{t("orientationHorizontal")}</span>
              </Button>
            </div>
            <label className="flex items-center gap-2 text-ds-caption font-semibold text-ds-muted">
              <span className="sr-only sm:not-sr-only">{t("motionLabel")}</span>
              <Switch checked={motionOff === false} disabled={saving || motionOff == null} onCheckedChange={toggleMotion} />
            </label>
          </div>
        </Card>
        {saveFailed && <p className="mt-2 rounded-ds-control bg-ds-destructive-soft p-3 text-sm font-semibold text-ds-destructive" role="alert">{t("motionError")}</p>}
        {tabs}
      </div>

      {usesChapterPicker && (
        <nav className="learn-chapter-picker" aria-label={t("chapterProgress")}>
          <Button variant="ghost" size="icon" aria-label={t("previousChapter")} disabled={activeChapterIndex <= 0}
            onClick={() => goToChapter(chapterNumbers[activeChapterIndex - 1]!)}>
            <ChevronLeft size={20} aria-hidden />
          </Button>
          <form className="flex min-w-0 items-center gap-1" onSubmit={(event) => {
            event.preventDefault();
            submitPendingChapter();
          }}>
            <NativeSelect className="w-38 max-w-full font-semibold" aria-label={t("jumpChapterLabel")} value={pendingChapter} onChange={(event) => setPendingChapter(event.target.value)}>
              <option value="" disabled>{t("chapterOption", { n: activeChapter, total: chapterNumbers.length })}</option>
              {chapterNumbers.map((chapter) => (
                <option key={chapter} value={chapter}>{t("chapterOption", { n: chapter, total: chapterNumbers.length })}</option>
              ))}
            </NativeSelect>
            <Button type="submit" size="sm" disabled={!pendingChapter}>{t("goToChapter")}</Button>
          </form>
          <Button variant="ghost" size="icon" aria-label={t("nextChapter")} disabled={activeChapterIndex >= chapterNumbers.length - 1}
            onClick={() => goToChapter(chapterNumbers[activeChapterIndex + 1]!)}>
            <ChevronRight size={20} aria-hidden />
          </Button>
        </nav>
      )}

      <div className="learn-map-content">
        {children}
      </div>

      {chapterNumbers.length > 1 && !usesChapterPicker && (
        <div className="learn-scroll-hint" data-testid="learn-scroll-hint" aria-hidden>
          {t("scrollHint")} <ArrowDown size={15} />
        </div>
      )}
      {!usesChapterPicker && (
        <nav className="learn-chapter-dots" aria-label={t("chapterProgress")}>
          {chapterNumbers.map((chapter) => (
            <Button key={chapter} size="icon" variant={chapter === activeChapter ? "primary" : "outline"} aria-current={chapter === activeChapter ? "location" : undefined}
              aria-label={t("jumpToChapterNumber", { n: chapter })} onClick={() => goToChapter(chapter)}>
              <span className="whitespace-nowrap leading-4" aria-hidden>{t("chapterDot", { n: chapter })}</span>
            </Button>
          ))}
        </nav>
      )}
    </div>
  );
}
