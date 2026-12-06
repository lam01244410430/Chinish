/** Unit tests for the Google Translate sentence integration (plan §2).
 * The key comes from the environment only; without it the integration
 * returns null and the caller falls back to the dictionary gloss view. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { translateSentence } from "@/server/translate";

describe("translateSentence", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.GOOGLE_TRANSLATE_API_KEY;
  });

  it("returns null without a key and for blank text even with a key", async () => {
    // A throwing fetch proves the early return happens before any network call:
    // without it, a dropped early return would still resolve null via a
    // real-network failure and pass.
    const fetchMock = vi.fn(async () => { throw new Error("must not be called"); });
    vi.stubGlobal("fetch", fetchMock);
    delete process.env.GOOGLE_TRANSLATE_API_KEY;
    await expect(translateSentence("你好", "vi")).resolves.toBeNull();
    process.env.GOOGLE_TRANSLATE_API_KEY = "test-key";
    await expect(translateSentence("   ", "vi")).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns the translation and detected language, key in the header not the body or URL", async () => {
    process.env.GOOGLE_TRANSLATE_API_KEY = "test-key";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ data: { translations: [{ translatedText: "xin chào", detectedSourceLanguage: "zh-CN" }] } }),
    } as unknown as Response);
    await expect(translateSentence("你好", "vi")).resolves.toEqual({ text: "xin chào", sourceLang: "zh-CN" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe("https://translation.googleapis.com/language/translate/v2");
    expect(url).not.toContain("test-key");
    expect(init.headers).toMatchObject({ "x-goog-api-key": "test-key" });
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ q: "你好", target: "vi", format: "text" });
    expect(body).not.toHaveProperty("key");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("returns null on a non-OK response, an empty translation, and a fetch failure", async () => {
    process.env.GOOGLE_TRANSLATE_API_KEY = "test-key";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) } as unknown as Response);
    await expect(translateSentence("你好", "vi")).resolves.toBeNull();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: { translations: [{}] } }) } as unknown as Response);
    await expect(translateSentence("你好", "vi")).resolves.toBeNull();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: {} }) } as unknown as Response);
    await expect(translateSentence("你好", "vi")).resolves.toBeNull();
    fetchMock.mockRejectedValue(new Error("down"));
    await expect(translateSentence("你好", "vi")).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
