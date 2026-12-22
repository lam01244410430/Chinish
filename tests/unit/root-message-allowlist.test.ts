import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT_MESSAGE_EXCLUDED_NAMESPACES, rootClientMessages } from "@/lib/root-message-allowlist";

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    return entry.isDirectory()
      ? sourceFiles(entryPath)
      : entry.isFile() && /\.(ts|tsx)$/.test(entry.name)
        ? [entryPath]
        : [];
  });
}

describe("root client message namespaces", () => {
  it("keeps every literal client namespace except admin in the root message payload", () => {
    const sourceRoot = path.join(process.cwd(), "src");
    const messages = JSON.parse(readFileSync(path.join(process.cwd(), "messages/en.json"), "utf8")) as Record<string, unknown>;
    const rootMessages = rootClientMessages(messages);
    const excluded = new Set<string>(ROOT_MESSAGE_EXCLUDED_NAMESPACES);
    const namespaces = new Map<string, string[]>();
    const namespaceCall = /\buseTranslations\s*\(\s*["']([^"']+)["']\s*\)/g;
    const rootLayout = readFileSync(path.join(sourceRoot, "app/layout.tsx"), "utf8");

    expect(rootLayout).toContain("messages={rootClientMessages(messages)}");
    expect(excluded.has("admin")).toBe(true);
    expect(rootMessages).not.toHaveProperty("admin");
    for (const file of sourceFiles(sourceRoot)) {
      const source = readFileSync(file, "utf8");
      if (!/^\s*["']use client["'];?/.test(source)) continue;
      for (const match of source.matchAll(namespaceCall)) {
        const namespace = match[1]!.split(".")[0]!;
        namespaces.set(namespace, [...(namespaces.get(namespace) ?? []), path.relative(sourceRoot, file)]);
      }
    }

    for (const [namespace, files] of namespaces) {
      if (namespace === "admin") {
        expect(excluded.has(namespace), files.join(", ")).toBe(true);
        expect(rootMessages, files.join(", ")).not.toHaveProperty(namespace);
      } else {
        expect(messages, `${namespace} used by ${files.join(", ")}`).toHaveProperty(namespace);
        expect(excluded.has(namespace), files.join(", ")).toBe(false);
        expect(rootMessages, files.join(", ")).toHaveProperty(namespace);
      }
    }
  });
});
