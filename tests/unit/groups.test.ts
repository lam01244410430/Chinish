import { afterAll, describe, expect, it } from "vitest";
import { digestClientIp, generateInviteCode, inviteCodeDigest, normalizeInviteCode } from "@/server/groups/invites";
import { utcWeekStart } from "@/server/groups/week";

const previousSecret = process.env.AUTH_SECRET;
process.env.AUTH_SECRET = "groups-pure-test-secret";

afterAll(() => {
  if (previousSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = previousSecret;
});

describe("group invite codes", () => {
  it("generates six characters from the approved alphabet", () => {
    const alphabet = /^[A-HJ-NP-Z2-9]{6}$/;
    for (let index = 0; index < 100; index += 1) {
      expect(generateInviteCode()).toMatch(alphabet);
    }
  });

  it("normalizes valid codes and rejects any other characters or lengths", () => {
    expect(normalizeInviteCode("  abcd23 \n")).toBe("ABCD23");
    for (const value of ["", "ABCDE", "ABCDEFG", "ABCI23", "ABCO23", "ABC023", "ABC123", "ABC-23"]) {
      expect(normalizeInviteCode(value)).toBeNull();
    }
  });

  it("stores only a keyed digest and hashes only the first forwarded IP", () => {
    const digest = inviteCodeDigest("ABCD23");
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(digest).not.toContain("ABCD23");
    expect(digestClientIp("203.0.113.8, 192.0.2.2")).toBe(digestClientIp("203.0.113.8"));
    expect(digestClientIp(null)).toBeNull();
  });
});

describe("UTC week start", () => {
  it("returns Monday at midnight UTC for dates throughout the week", () => {
    expect(utcWeekStart(new Date("2026-12-14T23:59:59.000Z")).toISOString()).toBe("2026-12-14T00:00:00.000Z");
    expect(utcWeekStart(new Date("2026-12-20T00:00:00.000Z")).toISOString()).toBe("2026-12-14T00:00:00.000Z");
    expect(utcWeekStart(new Date("2026-12-21T00:00:00.000Z")).toISOString()).toBe("2026-12-21T00:00:00.000Z");
  });
});
