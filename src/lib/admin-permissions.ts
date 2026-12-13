export type AdminPermission =
  | "workspace" | "overview" | "users" | "community" | "dictionary" | "imports"
  | "learning" | "games" | "exams" | "android" | "leaderboard" | "audit" | "settings" | "paid";

export type AdminRole = "USER" | "MODERATOR" | "ADMIN";

export function hasPermission(role: AdminRole, permission: AdminPermission): boolean {
  return role === "ADMIN" || (role === "MODERATOR" && (permission === "workspace" || permission === "community"));
}
