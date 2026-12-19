export type GroupActivity = "LOBBY" | "LESSON" | "REVIEW" | "EXAM" | "DICTIONARY" | "DOCUMENT";

export function activityForPath(pathname: string): GroupActivity {
  if (pathname.startsWith("/learn/lesson")) return "LESSON";
  if (pathname.startsWith("/review")) return "REVIEW";
  if (pathname.startsWith("/exam")) return "EXAM";
  if (pathname.startsWith("/dictionary")) return "DICTIONARY";
  if (pathname === "/materials" || pathname.startsWith("/materials/")) return "DOCUMENT";
  return "LOBBY";
}
