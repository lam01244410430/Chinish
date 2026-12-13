import { afterEach, expect, it, vi } from "vitest";
import { getAndroidReleaseOverview, parseBuildGradle, readOfflinePackManifest, validateUpdateManifest } from "@/server/admin-android";

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("node:fs/promises", () => ({ readFile: read }));
const gradle = `defaultConfig {
    applicationId "app.chinish.android"
    versionCode 16
    versionName "2.6.1"
  }`;
const sha256 = "a".repeat(64);
const tag = "android-v2.6.1";
const download = `https://github.com/example/chinish/releases/download/${tag}`;
const apk = { name: "app-release.apk", size: 256, browser_download_url: `${download}/app-release.apk`, digest: `sha256:${sha256}` };
const manifest = { versionCode: 16, versionName: "2.6.1", size: apk.size, url: apk.browser_download_url, sha256 };
const pack = {
  id: "pack", schema: 3, search: "fts4-unicode61", file: "dictionary.sqlite",
  bytes: 128, gzipBytes: 32, sha256,
  rows: { word: 0, sense: 0, example: 0, hsk: 0, synonym: 0, antonym: 0 },
};
const packAsset = { name: "manifest.json", size: 512, browser_download_url: `${download}/manifest.json` };
const release = {
  tag_name: tag, published_at: "2026-12-12T00:00:00Z", prerelease: false, draft: false,
  assets: [apk, { name: "update.json", size: 100, browser_download_url: `${download}/update.json` }],
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  read.mockReset();
});

it("reads the build defaultConfig, and returns null for missing or invalid versions", () => {
  expect(parseBuildGradle(gradle)).toEqual({ applicationId: "app.chinish.android", versionCode: 16, versionName: "2.6.1" });
  expect(parseBuildGradle("")).toBeNull();
  expect(parseBuildGradle(gradle.replace("16", "0"))).toBeNull();
});

it("checks version, digest, URL, and size against the APK; distinguishes unknown digest", () => {
  expect(validateUpdateManifest(manifest, apk).valid).toBe(true);
  expect(validateUpdateManifest(manifest, { ...apk, digest: null }).checks.digest).toBeNull();
  expect(validateUpdateManifest({ ...manifest, sha256: "b".repeat(64) }, apk).valid).toBe(false);
  expect(validateUpdateManifest({ ...manifest, sha256: "wrong", size: 0, url: "https://elsewhere.test/app.apk", versionName: " ", versionCode: 1.5 }, apk))
    .toMatchObject({ valid: false, checks: { versionCode: false, versionName: false, sha256: false, size: false, url: false, digest: false } });
  expect(validateUpdateManifest(null, undefined).valid).toBe(false);
});

it("reports local pack presence, absence and malformed JSON separately", async () => {
  read.mockRejectedValueOnce(Object.assign(new Error(), { code: "ENOENT" })).mockResolvedValueOnce("{")
    .mockResolvedValueOnce(JSON.stringify(pack));
  await expect(readOfflinePackManifest()).resolves.toEqual({ state: "missing" });
  await expect(readOfflinePackManifest()).resolves.toEqual({ state: "invalid" });
  await expect(readOfflinePackManifest()).resolves.toMatchObject({ state: "available", manifest: { bytes: 128 } });
});

it("uses GitHub's actual latest for OTA; does not send the token to the download URL or expose it", async () => {
  vi.stubEnv("CHINISH_GITHUB_REPO", "example/chinish");
  vi.stubEnv("GITHUB_TOKEN", "test-token");
  read.mockImplementation(async (file: string) => {
    if (file.endsWith("build.gradle")) return gradle;
    throw Object.assign(new Error(), { code: "ENOENT" });
  });
  let latest = release;
  const request = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === `${download}/update.json`) {
      expect(options?.headers).toBeUndefined();
      return Response.json(manifest);
    }
    expect(new Headers(options?.headers).get("authorization")).toBe("Bearer test-token");
    if (url.endsWith("/latest")) return Response.json(latest);
    return Response.json([release, { ...release, tag_name: "web-v7" }]);
  });
  vi.stubGlobal("fetch", request);
  const overview = await getAndroidReleaseOverview();
  expect(overview).toMatchObject({ ota: "upToDate", github: { latest: { tag, update: { validation: { valid: true } } } }, offline: { source: "unavailable" } });
  expect(overview.github.releases).toHaveLength(1);
  expect(JSON.stringify(overview)).not.toContain("test-token");
  latest = { ...release, tag_name: "web-v7", assets: [] };
  await expect(getAndroidReleaseOverview()).resolves.toMatchObject({ ota: "latestNotAndroid", github: { latest: null } });
});

it.each(["example/chinish", "ExAmPlE/Chinish"])("prefers the latest release manifest over a local development pack without sending credentials to the asset for %s", async (repo) => {
  vi.stubEnv("CHINISH_GITHUB_REPO", repo);
  vi.stubEnv("GITHUB_TOKEN", "test-token");
  vi.stubEnv("NODE_ENV", "development");
  const latest = { ...release, assets: [apk, packAsset] };
  read.mockImplementation(async (file: string) => file.endsWith("build.gradle") ? gradle : JSON.stringify(pack));
  const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === packAsset.browser_download_url) {
      expect(new Headers(options?.headers).has("authorization")).toBe(false);
      return Response.json({ ...pack, id: "published-pack" });
    }
    return Response.json(url.endsWith("/latest") ? latest : [{ ...latest, assets: [apk] }]);
  });
  vi.stubGlobal("fetch", fetchMock);
  await expect(getAndroidReleaseOverview()).resolves.toMatchObject({ offline: { source: "release", manifest: { id: "published-pack" } } });
  expect(read).toHaveBeenCalledTimes(1);
});

it.each([
  ["invalid manifest", () => Response.json({ id: "malformed" })],
  ["malformed JSON", () => new Response("{")],
  ["failed download", () => new Response(null, { status: 503 })],
])("falls back only in development when the release manifest has %s", async (_case, assetResponse) => {
  vi.stubEnv("CHINISH_GITHUB_REPO", "example/chinish");
  const latest = { ...release, assets: [apk, packAsset] };
  const fetchMock = vi.fn(async (url: string) => {
    if (url === packAsset.browser_download_url) return assetResponse();
    return Response.json(url.endsWith("/latest") ? latest : [latest]);
  });
  vi.stubGlobal("fetch", fetchMock);
  read.mockImplementation(async (file: string) => file.endsWith("build.gradle") ? gradle : JSON.stringify(pack));

  vi.stubEnv("NODE_ENV", "production");
  await expect(getAndroidReleaseOverview()).resolves.toMatchObject({ offline: { source: "unavailable" } });
  expect(fetchMock).toHaveBeenCalledWith(packAsset.browser_download_url, expect.anything());
  expect(read).toHaveBeenCalledTimes(1);

  vi.stubEnv("NODE_ENV", "development");
  await expect(getAndroidReleaseOverview()).resolves.toMatchObject({ offline: { source: "local", manifest: { id: "pack" } } });
  read.mockImplementation(async (file: string) => {
    if (file.endsWith("build.gradle")) return gradle;
    throw Object.assign(new Error(), { code: "ENOENT" });
  });
  await expect(getAndroidReleaseOverview()).resolves.toMatchObject({ offline: { source: "unavailable" } });
});

it("only falls back to the local manifest in development when the latest release has no manifest", async () => {
  vi.stubEnv("CHINISH_GITHUB_REPO", "example/chinish");
  const latest = { ...release, assets: [apk] };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.endsWith("/latest") ? latest : [latest])));
  read.mockImplementation(async (file: string) => file.endsWith("build.gradle") ? gradle : JSON.stringify(pack));

  vi.stubEnv("NODE_ENV", "production");
  await expect(getAndroidReleaseOverview()).resolves.toMatchObject({ offline: { source: "unavailable" } });
  expect(read).toHaveBeenCalledTimes(1);
  vi.stubEnv("NODE_ENV", "development");
  await expect(getAndroidReleaseOverview()).resolves.toMatchObject({ offline: { source: "local", manifest: { id: "pack" } } });
});

it("renders honest empty and rate-limited states without a GitHub token", async () => {
  vi.stubEnv("GITHUB_TOKEN", "");
  vi.stubEnv("GH_TOKEN", "");
  read.mockRejectedValue(Object.assign(new Error(), { code: "ENOENT" }));
  const request = vi.fn(async (url: string, options?: RequestInit) => {
    expect(new Headers(options?.headers).has("authorization")).toBe(false);
    return url.endsWith("/latest") ? new Response(null, { status: 404 }) : Response.json([]);
  });
  vi.stubGlobal("fetch", request);
  await expect(getAndroidReleaseOverview()).resolves.toMatchObject({ ota: "noRelease", github: { releases: [] } });
  request.mockImplementation(async () => new Response(null, { status: 403 }));
  await expect(getAndroidReleaseOverview()).resolves.toMatchObject({ ota: "githubUnavailable", github: { state: "unavailable", releases: [] } });
});
