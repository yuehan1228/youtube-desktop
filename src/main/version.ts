import type { UpdateInfo } from "~shared/types";

export const GITHUB_LATEST_RELEASE_API =
  "https://api.github.com/repos/yuehan1228/youtube-desktop/releases/latest";

export const GITHUB_RELEASES_PAGE_URL =
  "https://github.com/yuehan1228/youtube-desktop/releases";

const ALLOWED_GITHUB_UPDATE_HOSTS = new Set([
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
]);

const KNOWN_MAC_ARCH_TOKENS = [
  "arm64",
  "aarch64",
  "x64",
  "x86_64",
  "amd64",
  "intel",
];

const KNOWN_LINUX_ARCH_TOKENS = [
  "amd64",
  "x64",
  "x86_64",
  "arm64",
  "aarch64",
  "armhf",
  "i386",
];

function isSafeGitHubUpdateUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === "https:" &&
      ALLOWED_GITHUB_UPDATE_HOSTS.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

function getMacArchCandidates(arch: string): string[] {
  const normalized = arch.trim().toLowerCase();
  if (normalized === "arm64") return ["arm64", "aarch64"];
  if (normalized === "x64") return ["x64", "x86_64", "amd64", "intel"];
  return normalized ? [normalized] : [];
}

export interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

export type UpdateCheckResult =
  | { status: "update-available"; info: UpdateInfo }
  | { status: "up-to-date" }
  | { status: "error"; errorMessage: string };

/**
 * Parse a semantic version string (e.g. "v1.0.1" or "1.2.3-beta.1") into a
 * numeric [major, minor, patch] triplet.
 */
export function parseSemver(raw: string): [number, number, number] | null {
  const trimmed = raw.trim().replace(/^v/i, "");
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(trimmed);
  if (!match) return null;

  const major = Number.parseInt(match[1], 10);
  const minor = Number.parseInt(match[2], 10);
  const patch = Number.parseInt(match[3], 10);
  if (
    !Number.isSafeInteger(major) ||
    !Number.isSafeInteger(minor) ||
    !Number.isSafeInteger(patch)
  ) {
    return null;
  }
  return [major, minor, patch];
}

export function isNewerVersion(latest: string, current: string): boolean {
  const latestParts = parseSemver(latest);
  const currentParts = parseSemver(current);
  if (!latestParts || !currentParts) return false;

  for (let i = 0; i < 3; i += 1) {
    if (latestParts[i] > currentParts[i]) return true;
    if (latestParts[i] < currentParts[i]) return false;
  }
  return false;
}

/**
 * Select the most suitable macOS .dmg asset URL matching the current CPU arch,
 * falling back only to universal or arch-agnostic .dmg assets.
 */
export function selectMacDmgDownloadUrl(
  assets: GitHubReleaseAsset[],
  arch: string,
): string | null {
  const validDmgs = assets.filter((asset) => {
    const name = asset.name?.toLowerCase() ?? "";
    const url = asset.browser_download_url ?? "";
    return name.endsWith(".dmg") && isSafeGitHubUpdateUrl(url);
  });
  if (validDmgs.length === 0) return null;

  const archCandidates = getMacArchCandidates(arch);
  const preferred =
    archCandidates.length > 0
      ? validDmgs.find((asset) => {
          const name = asset.name?.toLowerCase() ?? "";
          return archCandidates.some((token) => name.includes(token));
        })
      : undefined;
  const universal = validDmgs.find((asset) =>
    (asset.name?.toLowerCase() ?? "").includes("universal"),
  );
  const archAgnostic = validDmgs.find((asset) => {
    const name = asset.name?.toLowerCase() ?? "";
    return !KNOWN_MAC_ARCH_TOKENS.some((token) => name.includes(token));
  });
  return (preferred ?? universal ?? archAgnostic)?.browser_download_url ?? null;
}

function getLinuxArchCandidates(arch: string): string[] {
  const normalized = arch.trim().toLowerCase();
  if (normalized === "x64") return ["amd64", "x64", "x86_64"];
  if (normalized === "arm64") return ["arm64", "aarch64"];
  return normalized ? [normalized] : [];
}

/**
 * Select the most suitable Linux .deb asset URL matching the current CPU arch,
 * falling back only to arch-agnostic .deb assets.
 */
export function selectLinuxDebDownloadUrl(
  assets: GitHubReleaseAsset[],
  arch: string,
): string | null {
  const validDebs = assets.filter((asset) => {
    const name = asset.name?.toLowerCase() ?? "";
    const url = asset.browser_download_url ?? "";
    return name.endsWith(".deb") && isSafeGitHubUpdateUrl(url);
  });
  if (validDebs.length === 0) return null;

  const archCandidates = getLinuxArchCandidates(arch);
  const preferred =
    archCandidates.length > 0
      ? validDebs.find((asset) => {
          const name = asset.name?.toLowerCase() ?? "";
          return archCandidates.some((token) => name.includes(token));
        })
      : undefined;
  const archAgnostic = validDebs.find((asset) => {
    const name = asset.name?.toLowerCase() ?? "";
    return !KNOWN_LINUX_ARCH_TOKENS.some((token) => name.includes(token));
  });
  return (preferred ?? archAgnostic)?.browser_download_url ?? null;
}

function cleanReleaseNotes(rawBody: unknown): string {
  if (typeof rawBody !== "string") return "";
  const trimmed = rawBody.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 600) return trimmed;
  return `${trimmed.slice(0, 597).trimEnd()}...`;
}

export function parseGitHubReleaseResponse(
  payload: unknown,
  currentVersion: string,
  arch: string,
  platform: NodeJS.Platform = "darwin",
): UpdateCheckResult {
  if (!payload || typeof payload !== "object") {
    return { status: "error", errorMessage: "GitHub Releases 返回格式无效。" };
  }

  const record = payload as Record<string, unknown>;
  if (record.draft === true || record.prerelease === true) {
    return { status: "up-to-date" };
  }

  const tagName = typeof record.tag_name === "string" ? record.tag_name : "";
  const parsedLatest = parseSemver(tagName);
  if (!parsedLatest) {
    return { status: "error", errorMessage: "未找到有效的发布版本号。" };
  }

  if (!isNewerVersion(tagName, currentVersion)) {
    return { status: "up-to-date" };
  }

  const normalizedVersion = `${parsedLatest[0]}.${parsedLatest[1]}.${parsedLatest[2]}`;
  const htmlUrl = typeof record.html_url === "string" ? record.html_url : "";
  const releaseUrl = isSafeGitHubUpdateUrl(htmlUrl)
    ? htmlUrl
    : GITHUB_RELEASES_PAGE_URL;

  const rawAssets = Array.isArray(record.assets)
    ? (record.assets as GitHubReleaseAsset[])
    : [];
  const downloadUrl =
    (platform === "linux"
      ? selectLinuxDebDownloadUrl(rawAssets, arch)
      : selectMacDmgDownloadUrl(rawAssets, arch)) ?? releaseUrl;

  return {
    status: "update-available",
    info: {
      version: normalizedVersion,
      releaseUrl,
      downloadUrl,
      notes: cleanReleaseNotes(record.body),
    },
  };
}
