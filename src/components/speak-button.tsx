"use client";

import { Car, Volume2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { glyphHighlight, NORMAL_SPEECH_RATE, playSpeech, SLOW_SPEECH_RATE, type PlaybackHandle, type PlaybackState } from "@/lib/speech";

import { ChinishIcon } from "./chinish-icons";
import styles from "./dictionary-search.module.css";

export function SpeakButton({ text, size = 20, className = "", label, large = false, compact = false, onPlaybackResult, allowSlow = false, onPlaybackState, onUnavailable, showText = false, variant }: {
  text: string; size?: number; className?: string; label?: string; large?: boolean;
  compact?: boolean; variant?: "pill" | "design-system";
  onPlaybackResult?: (ok: boolean) => void; allowSlow?: boolean;
  onPlaybackState?: (state: PlaybackState) => void; onUnavailable?: (message: string) => void; showText?: boolean;
}) {
  const t = useTranslations("word");
  const ta = useTranslations("audio");
  const listenLabel = label ?? t("listen");
  const noVoiceLabel = t("noVoice");
  const [noVoice, setNoVoice] = useState(false);
  const [playbackState, setPlaybackState] = useState<PlaybackState>({ status: "idle" });
  const handleRef = useRef<PlaybackHandle | null>(null);
  const playingRateRef = useRef<number | null>(null);

  useEffect(() => () => {
    const handle = handleRef.current;
    handleRef.current = null;
    handle?.stop();
  }, [text]);

  function play(rate: number) {
    playingRateRef.current = rate;
    const handle = playSpeech(text, rate, (state) => {
      setPlaybackState(state);
      onPlaybackState?.(state);
      if (state.status === "idle") playingRateRef.current = null;
    });
    handleRef.current = handle;
    playingRateRef.current = handle ? rate : null;
    setNoVoice(!handle);
    if (!handle) {
      onUnavailable?.(noVoiceLabel);
      const idle = { status: "idle" } as const;
      setPlaybackState(idle);
      onPlaybackState?.(idle);
      playingRateRef.current = null;
    }
    onPlaybackResult?.(Boolean(handle));
  }

  const legacyButtonClass = `${large
    ? "speak-button inline-flex h-20 w-20 items-center justify-center rounded-2xl bg-brand text-white shadow-[0_4px_0_var(--color-brand-dark)] transition active:translate-y-1 active:shadow-none"
    : `speak-button inline-flex ${compact ? "h-9 min-h-9 w-9 min-w-9" : "h-11 min-w-11"} items-center justify-center rounded-full bg-brand-soft text-brand transition hover:bg-brand hover:text-white`} ${compact && noVoice ? "!bg-paper !text-muted !opacity-60 !cursor-not-allowed" : ""} focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40 ${variant === "pill" ? styles.iconPress : ""} ${className}`;
  const buttonClass = variant === "design-system" ? cn(buttonVariants({ variant: "outline", size: "icon" }), "text-brand-dark", className) : legacyButtonClass;
  const volume = variant === "pill" ? <ChinishIcon name="volume" size={size} /> : <Volume2 size={size} />;
  const glyphs = showText ? glyphHighlight(text, playbackState) : [];

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {showText && (
        <span className="hanzi" lang="zh-Hans">
          {glyphs.map((glyph, i) => <span key={i} className="speech-glyph" data-active={glyph.active ? "true" : undefined}>{glyph.text}</span>)}
        </span>
      )}
      {allowSlow ? (
        <span role="group" aria-label={label ?? t("listen")} className="flex flex-wrap items-center gap-2">
          <button type="button" aria-label={ta("listenNormal")} title={ta("listenNormal")} data-playing={playbackState.status === "playing" && playingRateRef.current === NORMAL_SPEECH_RATE ? "true" : undefined}
            onClick={() => play(NORMAL_SPEECH_RATE)} className={buttonClass}>
            {volume}
          </button>
          <button type="button" aria-label={ta("listenSlow")} title={ta("listenSlow")} data-playing={playbackState.status === "playing" && playingRateRef.current === SLOW_SPEECH_RATE ? "true" : undefined}
            onClick={() => play(SLOW_SPEECH_RATE)} className={buttonClass}>
            <Car size={size} />
          </button>
        </span>
      ) : (
        <button type="button" aria-label={listenLabel} title={compact && noVoice ? noVoiceLabel : listenLabel}
          aria-disabled={compact && noVoice ? true : undefined}
          data-playing={playbackState.status === "playing" ? "true" : undefined}
          onClick={() => play(NORMAL_SPEECH_RATE)} className={buttonClass}>
          {volume}
        </button>
      )}
      {noVoice && !compact && !onPlaybackResult && <span role="status" className={variant === "design-system" ? "text-ds-caption text-ds-muted" : "text-xs text-muted"}>{noVoiceLabel}</span>}
      {noVoice && compact && <span role="status" aria-live="polite" className="sr-only">{noVoiceLabel}</span>}
    </span>
  );
}
