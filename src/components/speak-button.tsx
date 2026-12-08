"use client";

import { Car, Volume2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { glyphHighlight, NORMAL_SPEECH_RATE, playSpeech, SLOW_SPEECH_RATE, type PlaybackHandle, type PlaybackState } from "@/lib/speech";

export function SpeakButton({ text, size = 20, className = "", label, large = false, compact = false, onPlaybackResult, allowSlow = false, onPlaybackState, onUnavailable, showText = false }: {
  text: string; size?: number; className?: string; label?: string; large?: boolean;
  compact?: boolean;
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
    const unavailable = () => {
      setNoVoice(true);
      onUnavailable?.(noVoiceLabel);
      onPlaybackResult?.(false);
    };
    const handle = playSpeech(text, rate, (state) => {
      setPlaybackState(state);
      onPlaybackState?.(state);
      if (state.status === "idle") playingRateRef.current = null;
    }, unavailable);
    handleRef.current = handle;
    playingRateRef.current = handle ? rate : null;
    setNoVoice(!handle);
    if (!handle) {
      unavailable();
      const idle = { status: "idle" } as const;
      setPlaybackState(idle);
      onPlaybackState?.(idle);
      playingRateRef.current = null;
    } else onPlaybackResult?.(true);
  }

  const buttonClass = `${large
    ? "speak-button inline-flex h-20 w-20 items-center justify-center rounded-2xl bg-brand text-white shadow-[0_4px_0_var(--color-brand-dark)] transition active:translate-y-1 active:shadow-none"
    : `speak-button inline-flex ${compact ? "h-9 min-h-9 w-9 min-w-9" : "h-11 min-w-11"} items-center justify-center rounded-full bg-brand-soft text-brand transition hover:bg-brand hover:text-white`} ${compact && noVoice ? "!bg-paper !text-muted !opacity-60 !cursor-not-allowed" : ""} focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/40 ${className}`;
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
            <Volume2 size={size} />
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
          <Volume2 size={size} />
        </button>
      )}
      {noVoice && !compact && !onPlaybackResult && <span role="status" className="text-xs text-muted">{noVoiceLabel}</span>}
      {noVoice && compact && <span role="status" aria-live="polite" className="sr-only">{noVoiceLabel}</span>}
    </span>
  );
}
