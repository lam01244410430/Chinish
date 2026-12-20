import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import vi from "../../messages/vi.json";
import zh from "../../messages/zh.json";
import { cn } from "@/lib/cn";

describe("public design system", () => {
  it("merges type and control size tokens without dropping an unrelated color or target width", () => {
    const classes = cn("text-ds-body text-ds-on-brand min-w-ds-target min-h-ds-target px-6", "text-ds-title min-h-12 px-2");
    expect(classes).toContain("text-ds-title");
    expect(classes).toContain("text-ds-on-brand");
    expect(classes).toContain("min-w-ds-target");
    expect(classes).not.toContain("text-ds-body");
    expect(classes).not.toContain("min-h-ds-target");
    expect(classes).toContain("min-h-12");
    expect(classes).not.toContain("px-6");
  });

  it("keeps the complete preview inventory localized across all three locales", () => {
    const keys = (entry: object, parent = ""): string[] =>
      Object.entries(entry).flatMap(([key, value]) =>
        typeof value === "string" && value.trim() ? [parent + key] :
          value && typeof value === "object" ? keys(value, parent + key + ".") : [],
      ).sort();

    expect(keys(vi.designSystem)).toEqual(keys(en.designSystem));
    expect(keys(zh.designSystem)).toEqual(keys(en.designSystem));
  });
});
