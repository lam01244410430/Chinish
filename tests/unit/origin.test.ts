/** Unit tests for the contribution-route origin check (Devin Review PR #10). */
import { describe, expect, it } from "vitest";
import { isAllowedOrigin, trustedAppOrigin } from "@/server/origin";

describe("trustedAppOrigin", () => {
  it("prefers the configured auth URL", () => {
    expect(trustedAppOrigin("https://chinish.vercel.app/auth", "http://localhost:3000/api/x")).toBe("https://chinish.vercel.app");
    expect(trustedAppOrigin("not a url", "http://localhost:3000/api/x")).toBeNull();
  });
  it("falls back to the request's own origin when nothing is configured", () => {
    expect(trustedAppOrigin(undefined, "http://localhost:3000/api/words/abc/contributions")).toBe("http://localhost:3000");
    expect(trustedAppOrigin(null, "not a url")).toBeNull();
  });
});

describe("isAllowedOrigin", () => {
  it("allows a missing Origin header", () => {
    expect(isAllowedOrigin(null, undefined, "http://localhost:3000/api/x")).toBe(true);
  });
  it("allows the same origin with no auth URL configured", () => {
    expect(isAllowedOrigin("http://localhost:3000", undefined, "http://localhost:3000/api/words/abc/contributions")).toBe(true);
  });
  it("rejects a cross-site origin with no auth URL configured", () => {
    expect(isAllowedOrigin("https://evil.example", undefined, "http://localhost:3000/api/x")).toBe(false);
  });
  it("rejects a malformed origin and a mismatched configured origin", () => {
    expect(isAllowedOrigin(":::", undefined, "http://localhost:3000/api/x")).toBe(false);
    expect(isAllowedOrigin("http://localhost:3000", "https://chinish.vercel.app", "http://localhost:3000/api/x")).toBe(false);
    expect(isAllowedOrigin("https://chinish.vercel.app", "https://chinish.vercel.app", "http://localhost:3000/api/x")).toBe(true);
  });
});
