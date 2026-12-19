export function displayUserName(name: string | null, email: string): string {
  if (name?.trim()) return name.trim();
  const local = [...email.split("@")[0]!];
  return `${local.slice(0, Math.min(3, Math.max(0, local.length - 1))).join("")}***`;
}
