"use client";

import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { saveLearnMotion } from "@/app/learn/actions";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export function LearnMap({ userId, motionPreference, chapterNumbers, tabs, children }: {
  userId: string;
  motionPreference: boolean | null;
  chapterNumbers: number[];
  tabs: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("learn");
  const storageKey = `chinish:learn:motion:${userId}`;
  const [motionOff, setMotionOff] = useState(motionPreference);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [activeChapter, setActiveChapter] = useState(chapterNumbers[0] ?? 1);
  const root = useRef<HTMLDivElement>(null);
  const usesChapterPicker = chapterNumbers.length > 12;
  const activeChapterIndex = Math.max(0, chapterNumbers.indexOf(activeChapter));

  useLayoutEffect(() => {
    let local = null;
    try {
      local = localStorage.getItem(storageKey);
    } catch {
      // The account preference still works with browser storage blocked.
    }
    setMotionOff(motionPreference ?? (local == null ? matchMedia("(prefers-reduced-motion: reduce)").matches : local === "off"));
  }, [motionPreference, storageKey]);

  useGSAP(() => {
    if (motionOff !== false || !root.current) return;
    const chapters = Array.from(root.current.querySelectorAll<HTMLElement>(".learn-chapter"));
    const inners = chapters.map((chapter) => chapter.querySelector(".learn-chapter-inner")!);
    const hint = root.current.querySelector(".learn-scroll-hint");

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
  }, { scope: root, dependencies: [motionOff], revertOnUpdate: true });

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
    const tabs = root.current.querySelector<HTMLElement>(".learn-world-tabs");
    const selectedTab = tabs?.querySelector('[aria-current="page"]');
    if (tabs && selectedTab) {
      tabs.scrollLeft += selectedTab.getBoundingClientRect().left - tabs.getBoundingClientRect().left
        - (tabs.clientWidth - selectedTab.getBoundingClientRect().width) / 2;
    }

    let frame = 0;
    const updateChapter = () => {
      frame = 0;
      const middle = window.innerHeight / 2;
      if (!chapters.length) return;
      let active = chapters[0];
      for (const chapter of chapters) {
        if (chapter.getBoundingClientRect().top > middle) break;
        active = chapter;
      }
      const atPageEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      if (atPageEnd) active = chapters[chapters.length - 1];
      if (active) setActiveChapter(Number(active.dataset.chapter));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(updateChapter);
    };

    updateChapter();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  async function toggleMotion() {
    if (motionOff == null || saving) return;

    const next = !motionOff;
    let previousLocal = null;
    try {
      previousLocal = localStorage.getItem(storageKey);
      localStorage.setItem(storageKey, next ? "off" : "on");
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
      if (previousLocal == null) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, previousLocal);
    } catch {
      // The previous setting is already restored in the interface.
    }
  }

  function goToChapter(chapter: number) {
    root.current?.querySelector(`[data-chapter="${chapter}"]`)?.scrollIntoView({
      block: "start",
      behavior: motionOff === false ? "smooth" : "instant",
    });
  }

  return (
    <div className="learn-map" ref={root} data-motion={motionOff === false ? "on" : "off"} data-chapter-nav={usesChapterPicker ? "picker" : "dots"}>
      <div className="learn-map-header">
        <h1>{t("title")}</h1>
        <div className="learn-motion">
          <span>{t("motionLabel")}</span>
          <button type="button" role="switch" aria-label={t("motionLabel")} aria-checked={motionOff === false}
            disabled={saving || motionOff == null} onClick={toggleMotion}>
            <span />
          </button>
          <strong>{t(motionOff === false ? "motionOn" : "motionOff")}</strong>
        </div>
      </div>
      {saveFailed && <p className="learn-world-note" role="alert">{t("motionError")}</p>}
      {tabs}
      {children}
      {chapterNumbers.length > 1 && !usesChapterPicker && (
        <div className="learn-scroll-hint" data-testid="learn-scroll-hint" aria-hidden>
          {t("scrollHint")} <ArrowDown size={15} />
        </div>
      )}
      {usesChapterPicker ? (
        <nav className="learn-chapter-picker" aria-label={t("chapterProgress")}>
          <button type="button" aria-label={t("previousChapter")} disabled={activeChapterIndex <= 0}
            onClick={() => goToChapter(chapterNumbers[activeChapterIndex - 1]!)}>
            <ChevronLeft size={20} aria-hidden />
          </button>
          <select aria-label={t("jumpChapterLabel")} value={activeChapter} onChange={(event) => goToChapter(Number(event.target.value))}>
            {chapterNumbers.map((chapter) => (
              <option key={chapter} value={chapter}>{t("chapterOption", { n: chapter, total: chapterNumbers.length })}</option>
            ))}
          </select>
          <button type="button" aria-label={t("nextChapter")} disabled={activeChapterIndex >= chapterNumbers.length - 1}
            onClick={() => goToChapter(chapterNumbers[activeChapterIndex + 1]!)}>
            <ChevronRight size={20} aria-hidden />
          </button>
        </nav>
      ) : (
        <nav className="learn-chapter-dots" aria-label={t("chapterProgress")}>
          {chapterNumbers.map((chapter) => (
            <button key={chapter} type="button" aria-current={chapter === activeChapter ? "location" : undefined}
              aria-label={t("jumpToChapter", { n: chapter })} onClick={() => goToChapter(chapter)}>
              <span aria-hidden>{t("chapterDot", { n: chapter })}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
