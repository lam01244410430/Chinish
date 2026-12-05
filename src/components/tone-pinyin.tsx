import { toneOf } from "@/lib/pinyin";

const COLORS = ["", "text-rose-700", "text-amber-800", "text-jade-dark", "text-blue-700", "text-slate-600"];

export function TonePinyin({ text }: { text: string }) {
  return <span>{text.split(/(\s+)/).map((syllable, i) => <span key={i} className={COLORS[toneOf(syllable)]}>{syllable}</span>)}</span>;
}
