import { net } from "electron";
import log from "electron-log";
import {
  GITHUB_LATEST_RELEASE_API,
  parseGitHubReleaseResponse,
  type UpdateCheckResult,
} from "./version";

const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Query GitHub Releases latest endpoint via Electron's `net.fetch` so macOS
 * system/TUN proxies are respected automatically.
 */
export async function checkForUpdates(
  currentVersion: string,
): Promise<UpdateCheckResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await net.fetch(GITHUB_LATEST_RELEASE_API, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": `YouTube-Desktop/${currentVersion}`,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        status: "error",
        errorMessage: `GitHub API 请求失败 (HTTP ${response.status})`,
      };
    }

    const payload: unknown = await response.json();
    return parseGitHubReleaseResponse(
      payload,
      currentVersion,
      process.arch,
      process.platform,
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "网络连接失败，请稍后重试。";
    log.warn("Update check failed", err);
    return {
      status: "error",
      errorMessage: message,
    };
  } finally {
    clearTimeout(timeout);
  }
}
