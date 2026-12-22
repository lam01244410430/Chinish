import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { authIpDigest, emailDigest, loginAttemptAllowed, recordFailedLogin, recordSignupAttempt, signupAllowed } from "@/server/auth-rate-limit";
import { db } from "@/server/db";

const prefix = `auth-rate-limit-${randomUUID()}`;
const previousSecret = process.env.AUTH_SECRET;
process.env.AUTH_SECRET ??= "auth-rate-limit-test-secret";

const emailHmac = emailDigest(`${prefix}@example.test`);
const ipHmac = authIpDigest("203.0.113.99")!;

afterAll(async () => {
  await db.authAttempt.deleteMany({ where: { OR: [{ emailDigest: emailHmac }, { ipDigest: ipHmac }] } });
  if (previousSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = previousSecret;
});

describe("auth rate limiting", () => {
  it("hashes emails and only the first forwarded IP", () => {
    expect(emailHmac).toMatch(/^[a-f0-9]{64}$/);
    expect(emailHmac).not.toContain(prefix);
    expect(authIpDigest("203.0.113.99, 192.0.2.2")).toBe(ipHmac);
    expect(authIpDigest(null)).toBeNull();
  });

  it("never rate limits loopback or private-network clients", () => {
    for (const ip of ["127.0.0.1", "::1", "::ffff:127.0.0.1", "10.0.0.8", "192.168.1.20", "172.16.0.5", "172.31.255.255"]) {
      expect(authIpDigest(ip)).toBeNull();
    }
    expect(authIpDigest("172.15.0.1")).not.toBeNull();
    expect(authIpDigest("172.32.0.1")).not.toBeNull();
    expect(authIpDigest("203.0.113.99")).not.toBeNull();
  });

  it("allows logins until the email failure limit, then blocks", async () => {
    expect(await loginAttemptAllowed(emailHmac, null)).toBe(true);
    for (let index = 0; index < 10; index += 1) await recordFailedLogin(emailHmac, null);
    expect(await loginAttemptAllowed(emailHmac, null)).toBe(false);
  });

  it("blocks by IP across different emails once the IP limit is reached", async () => {
    const sharedIp = authIpDigest("198.51.100.77")!;
    try {
      expect(await loginAttemptAllowed(emailDigest(`${prefix}-a@example.test`), sharedIp)).toBe(true);
      for (let index = 0; index < 30; index += 1) {
        await recordFailedLogin(emailDigest(`${prefix}-spray-${index}@example.test`), sharedIp);
      }
      expect(await loginAttemptAllowed(emailDigest(`${prefix}-victim@example.test`), sharedIp)).toBe(false);
      expect(await loginAttemptAllowed(emailDigest(`${prefix}-victim@example.test`), null)).toBe(true);
    } finally {
      await db.authAttempt.deleteMany({ where: { ipDigest: sharedIp } });
    }
  });

  it("expires failures outside the window", async () => {
    const oldEmail = emailDigest(`${prefix}-old@example.test`);
    const stale = new Date(Date.now() - 11 * 60 * 1000);
    await db.authAttempt.create({ data: { scope: "login", emailDigest: oldEmail, createdAt: stale } });
    expect(await loginAttemptAllowed(oldEmail, null)).toBe(true);
    await db.authAttempt.deleteMany({ where: { emailDigest: oldEmail } });
  });

  it("rate limits signups per IP within the hour window", async () => {
    const signupIp = authIpDigest("192.0.2.200")!;
    try {
      expect(await signupAllowed(signupIp)).toBe(true);
      for (let index = 0; index < 20; index += 1) await recordSignupAttempt(signupIp);
      expect(await signupAllowed(signupIp)).toBe(false);
    } finally {
      await db.authAttempt.deleteMany({ where: { ipDigest: signupIp } });
    }
  });
});
