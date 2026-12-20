"use client";

import { useMemo } from "react";

const COLORS = ["var(--color-brand)", "var(--color-ds-success)", "var(--color-ds-warning)", "var(--color-ds-info)", "var(--color-ds-destructive)"];

export function Confetti({ count = 60 }: { count?: number }) {
  const pieces = useMemo(
    () => Array.from({ length: count }, (_, i) => ({ left: Math.random() * 100, delay: Math.random() * 0.8, color: COLORS[i % COLORS.length], size: 6 + Math.random() * 6 })),
    [count],
  );
  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden>
      {pieces.map((p, i) => (
        <span
          key={i}
          className="absolute -top-4 block rounded-sm motion-safe:animate-fall"
          style={{ left: `${p.left}%`, width: p.size, height: p.size * 1.6, background: p.color, animationDelay: `${p.delay}s` }}
        />
      ))}
    </div>
  );
}
