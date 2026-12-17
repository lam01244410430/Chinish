import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

const positiveInt = z.number().int().positive();
const nonnegativeInt = z.number().int().nonnegative();
const sha256 = z.string().regex(/^[a-f0-9]{64}$/i);
const applicationId = "app.chinish.android";

export function parseBuildGradle(content: string) {
  const id = content.match(/^\s*applicationId\s+["']([^"']+)["']/m)?.[1];
  const versionName = content.match(/^\s*versionName\s+["']([^"']+)["']/m)?.[1];
  const versionCode = positiveInt.safeParse(Number(content.match(/^\s*versionCode\s+(\d+)\s*$/m)?.[1]));
  return id && versionName && versionCode.success ? { applicationId: id, versionName, versionCode: versionCode.data } : null;
}

async function readBuildGradle() {
  try {
    const build = parseBuildGradle(await readFile(path.join(process.cwd(), "mobile/android/app/build.gradle"), "utf8"));
    return build ? { ...build, matchesApplicationId: build.applicationId === applicationId } : null;
  } catch {
    return null;
  }
}

const offlineManifest = z.object({
  id: z.string().min(1),
  schema: positiveInt,
  search: z.string().min(1),
  file: z.string().min(1),
  sha256,
  bytes: positiveInt,
  gzipBytes: positiveInt,
  rows: z.object({
    word: nonnegativeInt, sense: nonnegativeInt, example: nonnegativeInt,
    hsk: nonnegativeInt, synonym: nonnegativeInt, antonym: nonnegativeInt,
    distinction: nonnegativeInt.default(0),
  }),
});

export async function readOfflinePackManifest() {
  try {
    const raw = await readFile(path.join(process.cwd(), "mobile/www/generated/manifest.json"), "utf8");
    const manifest = offlineManifest.parse(JSON.parse(raw));
    return { state: "available", manifest } as const;
  } catch (error) {
    return { state: (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "invalid" } as const;
  }
}

const assetSchema = z.object({
  name: z.string(),
  size: nonnegativeInt,
  browser_download_url: z.string(),
  digest: z.string().nullish(),
});
type Asset = z.infer<typeof assetSchema>;
const releaseSchema = z.object({
  tag_name: z.string(),
  draft: z.boolean(),
  prerelease: z.boolean(),
  published_at: z.string().nullish(),
  assets: z.array(assetSchema),
});
type Release = z.infer<typeof releaseSchema>;

export function validateUpdateManifest(manifest: unknown, apk: Pick<Asset, "size" | "browser_download_url" | "digest"> | undefined) {
  const fields = z.object({
    versionCode: z.unknown().optional(), versionName: z.unknown().optional(),
    sha256: z.unknown().optional(), size: z.unknown().optional(), url: z.unknown().optional(),
  }).safeParse(manifest);
  const data = fields.data;
  const code = positiveInt.safeParse(data?.versionCode);
  const name = z.string().trim().min(1).safeParse(data?.versionName);
  const hash = sha256.safeParse(data?.sha256);
  const digest = apk?.digest?.match(/^sha256:([a-f0-9]{64})$/i)?.[1];
  const checks = {
    versionCode: code.success,
    versionName: name.success,
    sha256: hash.success,
    size: Boolean(apk && positiveInt.safeParse(data?.size).success && data?.size === apk.size),
    url: Boolean(apk && data?.url === apk.browser_download_url),
    digest: digest ? hash.success && hash.data.toLowerCase() === digest.toLowerCase() : null,
  };
  return {
    checks,
    valid: Object.values(checks).every((check) => check !== false),
    versionCode: code.data,
    versionName: name.data,
    sha256: hash.data,
  };
}

const defaultRepo = "lam01244410430/Chinish";
const androidTag = /^android-v[\w.+-]+$/;
const assetName = /^[\w.+-]+$/;
const fetchOptions = { next: { revalidate: 300 } } as const;
type Update = { state: "missing" | "unavailable" } | {
  state: "available";
  validation: ReturnType<typeof validateUpdateManifest>;
};

function forRelease(repoURL: string, release: Release) {
  const downloadPath = `/releases/download/${release.tag_name}/`;
  const normalizedRepoURL = repoURL.toLowerCase();
  return release.assets.filter((asset) => assetName.test(asset.name) &&
    asset.browser_download_url.slice(0, repoURL.length).toLowerCase() === normalizedRepoURL &&
    asset.browser_download_url.slice(repoURL.length) === `${downloadPath}${asset.name}`);
}

async function fetchReleaseAsset(url: string) {
  const response = await fetch(url, { ...fetchOptions, signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error("GitHub asset unavailable");
  return response;
}

async function getOfflinePack(assetURL: string | undefined) {
  if (assetURL) {
    const payload: unknown = await fetchReleaseAsset(assetURL).then((response) => response.json()).catch(() => null);
    const manifest = offlineManifest.safeParse(payload);
    if (manifest.success) return { source: "release", manifest: manifest.data } as const;
  }
  if (process.env.NODE_ENV === "development") {
    const local = await readOfflinePackManifest();
    if (local.state === "available") return { source: "local", manifest: local.manifest } as const;
  }
  return { source: "unavailable" } as const;
}

async function readRelease(repoURL: string, release: Release) {
  const assets = forRelease(repoURL, release);
  const apks = assets.filter(({ name }) => name.toLowerCase().endsWith(".apk"));
  const manifest = assets.find(({ name }) => name === "update.json");
  let update: Update = { state: "missing" };
  if (manifest) {
    try {
      const response = await fetchReleaseAsset(manifest.browser_download_url);
      const payload: unknown = await response.json().catch((error: unknown) => {
        if (error instanceof SyntaxError) return null;
        throw error;
      });
      const url = z.object({ url: z.string() }).safeParse(payload).data?.url;
      const apk = apks.find((asset) => asset.browser_download_url === url) ?? (apks.length === 1 ? apks[0] : undefined);
      update = { state: "available", validation: validateUpdateManifest(payload, apk) };
    } catch {
      update = { state: "unavailable" };
    }
  }
  return {
    tag: release.tag_name,
    publishedAt: release.published_at ?? null,
    prerelease: release.prerelease,
    url: `${repoURL}/releases/tag/${release.tag_name}`,
    apks: apks.map(({ name, size, browser_download_url }) => ({ name, size, url: browser_download_url })),
    update,
  };
}

async function readGitHub(repo: string, repoURL: string) {
  const headers = new Headers({ Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" });
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const get = (suffix: string) => fetch(`https://api.github.com/repos/${repo}/releases${suffix}`, {
    ...fetchOptions, headers, redirect: "error", signal: AbortSignal.timeout(5_000),
  });

  try {
    const [firstPage, latestResponse] = await Promise.all([get("?per_page=100"), get("/latest")]);
    if (!latestResponse.ok && latestResponse.status !== 404) throw new Error("GitHub latest release unavailable");
    const latest = latestResponse.ok ? releaseSchema.parse(await latestResponse.json()) : null;
    const available: Release[] = [];
    for (let page = 1, response = firstPage; ; page += 1) {
      if (!response.ok) throw new Error("GitHub release list unavailable");
      const batch = z.array(releaseSchema).parse(await response.json());
      available.push(...batch.filter((release) => !release.draft && androidTag.test(release.tag_name)));
      if (!response.headers.get("link")?.includes('rel="next"')) break;
      response = await get(`?per_page=100&page=${page + 1}`);
    }
    const latestAndroid = latest && !latest.draft && !latest.prerelease && androidTag.test(latest.tag_name) ? latest : null;
    if (latestAndroid && !available.some((release) => release.tag_name === latestAndroid.tag_name)) available.unshift(latestAndroid);
    const releases = await Promise.all(available.map((release) =>
      readRelease(repoURL, latestAndroid?.tag_name === release.tag_name ? latestAndroid : release),
    ));
    return {
      state: "available", releases,
      latest: releases.find((release) => release.tag === latestAndroid?.tag_name) ?? null,
      latestTag: latest?.tag_name ?? null,
      packAssetURL: latestAndroid
        ? forRelease(repoURL, latestAndroid).find(({ name }) => name === "manifest.json")?.browser_download_url
        : undefined,
    } as const;
  } catch {
    return { state: "unavailable" as const, releases: [], latest: null, latestTag: null, packAssetURL: undefined };
  }
}

export async function getAndroidReleaseOverview() {
  const configuredRepo = process.env.CHINISH_GITHUB_REPO ?? defaultRepo;
  const repo = /^[\w-]+\/[\w.-]+$/.test(configuredRepo) ? configuredRepo : defaultRepo;
  const repoURL = `https://github.com/${repo}`;
  const [build, { packAssetURL, ...github }] = await Promise.all([readBuildGradle(), readGitHub(repo, repoURL)]);
  const offline = await getOfflinePack(packAssetURL);
  const update = github.latest?.update;
  const ota = github.state === "unavailable" ? "githubUnavailable"
    : !github.latest ? (github.latestTag ? "latestNotAndroid" : "noRelease")
      : update?.state === "unavailable" ? "updateUnavailable"
        : update?.state !== "available" ? "updateMissing"
          : !update.validation.valid ? "updateInvalid"
            : !build ? "buildUnavailable"
              : update.validation.versionCode! > build.versionCode ? "releaseAhead"
                : update.validation.versionCode! < build.versionCode ? "repoAhead" : "upToDate";
  return {
    build, offline, github, ota, applicationId,
    workflowURL: `${repoURL}/actions/workflows/android-apk.yml`,
    releasesURL: `${repoURL}/releases`,
  };
}
