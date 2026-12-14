import type { CSSProperties } from "react";
import { getLearnWorld, LEARN_PARTICLES } from "@/lib/learn-worlds";

export function LearnWorldBackdrop({ level, animated = true }: { level: number; animated?: boolean }) {
  const world = getLearnWorld(level);
  return (
    <div className="learn-world-backdrop" data-level={level} data-particle={world.particle} aria-hidden>
      <div className="learn-world-shapes" />
      {world.strip && (
        <div className="learn-world-strip" style={{ backgroundImage: `url("/learn/strips/strip-v5-1-${world.strip}.png")` }} />
      )}
      <div className="learn-world-particles">
        {animated && LEARN_PARTICLES.map((particle, index) => (
          <span key={index} style={{
            "--x": `${particle.x}%`,
            "--y": `${particle.y}%`,
            "--size": `${particle.size}px`,
            "--delay": `${particle.delay}s`,
            "--duration": `${particle.duration}s`,
          } as CSSProperties} />
        ))}
      </div>
      <div className="learn-world-vignette" />
    </div>
  );
}
