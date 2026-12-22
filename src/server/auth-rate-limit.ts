import { createHmac } from "node:crypto";
import { db } from "@/server/db";

const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_EMAIL_LIMIT = 10;
const LOGIN_IP_LIMIT = 30;
const SIGNUP_WINDOW_MS = 60 * 60 * 1000;
const SIGNUP_IP_LIMIT = 20;

function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is required for auth rate limiting");
  return secret;
}

export function emailDigest(email: string): string {
  return createHmac("sha256", authSecret()).update(`email:${email}`).digest("hex");
}

/** Loopback and RFC1918 clients cannot be distinguished per-user (direct/private-network traffic), so rate limiting them is meaningless. */
function isPrivateOrLoopback(ip: string): boolean {
  let normalized = ip.toLowerCase();
  if (normalized.startsWith("::ffff:")) normalized = normalized.slice("::ffff:".length);
  if (normalized === "::1" || normalized.startsWith("127.")) return true;
  if (normalized.startsWith("10.") || normalized.startsWith("192.168.")) return true;
  const match = normalized.match(/^172\.(\d+)\./);
  if (match) {
    const second = Number(match[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

export function authIpDigest(forwardedFor: string | null): string | null {
  const ip = forwardedFor?.split(",", 1)[0]?.trim();
  if (!ip || isPrivateOrLoopback(ip)) return null;
  return createHmac("sha256", authSecret()).update(`ip:${ip}`).digest("hex");
}

async function countRecent(scope: string, field: "emailDigest" | "ipDigest", digest: string, windowMs: number, now: Date): Promise<number> {
  const since = new Date(now.getTime() - windowMs);
  await db.authAttempt.deleteMany({ where: { scope, [field]: digest, createdAt: { lt: since } } });
  return db.authAttempt.count({ where: { scope, [field]: digest, createdAt: { gte: since } } });
}

/** Counting is best-effort exact: brute-force defence tolerates the rare race where concurrent attempts undercount by one. */
export async function loginAttemptAllowed(emailHmac: string, ipHmac: string | null, now = new Date()): Promise<boolean> {
  const emailAttempts = await countRecent("login", "emailDigest", emailHmac, LOGIN_WINDOW_MS, now);
  if (emailAttempts >= LOGIN_EMAIL_LIMIT) return false;
  if (ipHmac) {
    const ipAttempts = await countRecent("login", "ipDigest", ipHmac, LOGIN_WINDOW_MS, now);
    if (ipAttempts >= LOGIN_IP_LIMIT) return false;
  }
  return true;
}

export async function recordFailedLogin(emailHmac: string, ipHmac: string | null): Promise<void> {
  await db.authAttempt.create({ data: { scope: "login", emailDigest: emailHmac, ipDigest: ipHmac } });
}

export async function signupAllowed(ipHmac: string, now = new Date()): Promise<boolean> {
  const attempts = await countRecent("signup", "ipDigest", ipHmac, SIGNUP_WINDOW_MS, now);
  return attempts < SIGNUP_IP_LIMIT;
}

export async function recordSignupAttempt(ipHmac: string): Promise<void> {
  await db.authAttempt.create({ data: { scope: "signup", ipDigest: ipHmac } });
}
