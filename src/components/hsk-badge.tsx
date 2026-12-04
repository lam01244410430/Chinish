export function HskBadge({ level, className = "" }: { level: number | null; className?: string }) {
  if (level == null) return null;
  const label = level >= 7 ? "HSK 7-9" : `HSK ${level}`;
  const tone = level <= 2 ? "bg-jade-soft text-jade-dark" : level <= 4 ? "bg-amber-100 text-amber-800" : level <= 6 ? "bg-orange-100 text-orange-800" : "bg-brand-soft text-brand-dark";
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${tone} ${className}`}>{label}</span>;
}
