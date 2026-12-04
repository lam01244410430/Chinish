"use client";

import { useMemo } from "react";

const COLORS = ["#d9363e", "#12a37f", "#f5b301", "#3b82f6", "#a855f7"];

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
          className="animate-fall absolute -top-4 block rounded-sm"
          style={{ left: `${p.left}%`, width: p.size, height: p.size * 1.6, background: p.color, animationDelay: `${p.delay}s` }}
        />
      ))}
    </div>
  );
}
