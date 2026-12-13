import type { AdminPermission } from "./admin-permissions";

export const adminModules = [
  { id: "overview", path: "/admin", section: "overview" },
  { id: "users", path: "/admin/users", section: "operations" },
  { id: "community", path: "/admin/community", section: "operations" },
  { id: "dictionary", path: "/admin/dictionary", section: "content" },
  { id: "imports", path: "/admin/imports", section: "content" },
  { id: "learning", path: "/admin/learning", section: "content" },
  { id: "games", path: "/admin/games", section: "content" },
  { id: "exams", path: "/admin/exams", section: "content" },
  { id: "android", path: "/admin/android", section: "operations" },
  { id: "leaderboard", path: "/admin/leaderboard", section: "operations" },
  { id: "audit", path: "/admin/audit", section: "system" },
  { id: "settings", path: "/admin/settings", section: "system" },
  { id: "paid", path: "/admin/paid", section: "system" },
] as const satisfies readonly { id: AdminPermission; path: string; section: string }[];

export const adminSections = ["overview", "content", "operations", "system"] as const;
export type AdminModule = (typeof adminModules)[number];
