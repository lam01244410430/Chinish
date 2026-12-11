import { describe, expect, it } from "vitest";
import { pickMeaning } from "@/i18n/locales";

describe("pickMeaning", () => {
  it("uses Vietnamese meanings for the Vietnamese UI", () => {
    expect(pickMeaning("vi", "to love", "yêu")).toBe("yêu");
    expect(pickMeaning("vi", "to love", null)).toBe("to love");
  });

  it("uses English meanings for the English UI", () => {
    expect(pickMeaning("en", "to love", "yêu")).toBe("to love");
    expect(pickMeaning("en", null, "yêu")).toBe("yêu");
  });

  it("uses English meanings for the Chinese UI: a Chinese–English dictionary (Lam 2026-12-11 18:30)", () => {
    expect(pickMeaning("zh", "to love", "yêu")).toBe("to love");
    expect(pickMeaning("zh", null, "yêu")).toBe("yêu");
  });

  it("returns empty when both meanings are missing", () => {
    expect(pickMeaning("zh", null, null)).toBe("");
  });
});
