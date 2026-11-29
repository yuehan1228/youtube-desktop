import { app, screen } from "electron";
import log from "electron-log";
import fs from "node:fs";
import path from "node:path";
import type { PersistedConfig, WindowBounds } from "~shared/types";
import { isGoogleAuthUrl, isYouTubeHost } from "./domains";

const DEFAULT_WIDTH = 1280;
const DEFAULT_HEIGHT = 820;
const MIN_WIDTH = 900;
const MIN_HEIGHT = 600;

const DEFAULT_CONFIG: PersistedConfig = {
  zoomFactor: 1,
  restoreLastUrl: true,
  alwaysOnTop: false,
};

function getConfigPath(): string {
  return path.join(app.getPath("userData"), "config.json");
}

/**
 * Load persisted configuration from disk, falling back cleanly on missing or
 * corrupted files.
 */
export function loadConfig(): PersistedConfig {
  const configPath = getConfigPath();
  try {
    if (!fs.existsSync(configPath)) {
      return { ...DEFAULT_CONFIG };
    }
    const raw = fs.readFileSync(configPath, "utf8");
    const parsed = JSON.parse(raw) as Partial<PersistedConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      zoomFactor:
        typeof parsed.zoomFactor === "number" &&
        parsed.zoomFactor >= 0.5 &&
        parsed.zoomFactor <= 2.5
          ? parsed.zoomFactor
          : DEFAULT_CONFIG.zoomFactor,
      restoreLastUrl:
        typeof parsed.restoreLastUrl === "boolean"
          ? parsed.restoreLastUrl
          : DEFAULT_CONFIG.restoreLastUrl,
      alwaysOnTop:
        typeof parsed.alwaysOnTop === "boolean"
          ? parsed.alwaysOnTop
          : DEFAULT_CONFIG.alwaysOnTop,
      ignoredUpdateVersion:
        typeof parsed.ignoredUpdateVersion === "string"
          ? parsed.ignoredUpdateVersion
          : undefined,
    };
  } catch (err) {
    log.warn("Failed to load persisted config, using defaults", err);
    return { ...DEFAULT_CONFIG };
  }
}

/**
 * Persist configuration atomically via temp file + rename so crashes mid-write
 * cannot corrupt user settings.
 */
export function saveConfig(config: PersistedConfig): void {
  const configPath = getConfigPath();
  const dir = path.dirname(configPath);
  const tmpPath = `${configPath}.tmp`;
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(tmpPath, JSON.stringify(config, null, 2), "utf8");
    fs.renameSync(tmpPath, configPath);
  } catch (err) {
    log.warn("Failed to save persisted config", err);
  }
}

export function shouldPersistUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (!isYouTubeHost(parsed.hostname)) return false;
    return !isGoogleAuthUrl(rawUrl);
  } catch {
    return false;
  }
}

/**
 * Validate saved bounds against connected displays so windows never open
 * off-screen after unplugging an external monitor.
 */
export function getSafeWindowBounds(saved?: WindowBounds): {
  x?: number;
  y?: number;
  width: number;
  height: number;
} {
  const width =
    saved && typeof saved.width === "number" && saved.width >= MIN_WIDTH
      ? Math.round(saved.width)
      : DEFAULT_WIDTH;
  const height =
    saved && typeof saved.height === "number" && saved.height >= MIN_HEIGHT
      ? Math.round(saved.height)
      : DEFAULT_HEIGHT;

  if (
    saved &&
    typeof saved.x === "number" &&
    typeof saved.y === "number" &&
    Number.isFinite(saved.x) &&
    Number.isFinite(saved.y)
  ) {
    const x = Math.round(saved.x);
    const y = Math.round(saved.y);
    const displays = screen.getAllDisplays();
    const visible = displays.some((display) => {
      const area = display.workArea;
      const overlapX =
        Math.min(x + width, area.x + area.width) - Math.max(x, area.x);
      const overlapY =
        Math.min(y + height, area.y + area.height) - Math.max(y, area.y);
      return overlapX >= 120 && overlapY >= 80;
    });

    if (visible) {
      return { x, y, width, height };
    }
  }

  return { width, height };
}
