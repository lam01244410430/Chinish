import {
  BookOpen,
  Brain,
  Briefcase,
  ChartColumn,
  Building,
  Bus,
  Crown,
  Flag,
  GraduationCap,
  House,
  Library,
  MapPin,
  MessageSquare,
  MessagesSquare,
  Newspaper,
  Presentation,
  School,
  ScrollText,
  ShoppingBag,
  Sprout,
  type LucideIcon,
} from "lucide-react";

export const LEARN_SCENARIO_ACTS = ["start", "apply", "master"] as const;
export type LearnScenarioAct = (typeof LEARN_SCENARIO_ACTS)[number];

export type LearnScenarioTone = "jade" | "gold" | "sky" | "violet" | "brand" | "ink" | "ember";

export type LearnScenario = {
  tone: LearnScenarioTone;
  icons: Record<LearnScenarioAct, LucideIcon>;
};

/** Narrative structure for each HSK band. The copy lives in messages/*.json. */
export const LEARN_SCENARIOS: Record<number, LearnScenario> = {
  1: { tone: "jade", icons: { start: Sprout, apply: House, master: Flag } },
  2: { tone: "gold", icons: { start: ShoppingBag, apply: Bus, master: MapPin } },
  3: { tone: "sky", icons: { start: School, apply: Briefcase, master: MessagesSquare } },
  4: { tone: "violet", icons: { start: Building, apply: Newspaper, master: Presentation } },
  5: { tone: "brand", icons: { start: Briefcase, apply: ChartColumn, master: GraduationCap } },
  6: { tone: "ink", icons: { start: BookOpen, apply: Library, master: MessageSquare } },
  7: { tone: "ember", icons: { start: Brain, apply: ScrollText, master: Crown } },
};


export function getLearnScenario(level: number): LearnScenario {
  return LEARN_SCENARIOS[level] ?? LEARN_SCENARIOS[1]!;
}
