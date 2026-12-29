import { app, BrowserWindow, dialog, session, type Session } from "electron";
import log from "electron-log";
import {
  applyAuthRequestHeaders,
  applyChromeRequestHeaders,
  cleanUserAgent,
  getFirefoxAuthUserAgent,
  isGoogleAccountsHost,
  isYouTubeHost,
  YOUTUBE_HOME_URL,
} from "./domains";

const AUTH_COOKIE_NAMES = new Set([
  "SAPISID",
  "__Secure-3PAPISID",
  "SID",
  "LOGIN_INFO",
]);

const ALLOWED_YOUTUBE_PERMISSIONS = new Set([
  "fullscreen",
  "notifications",
  "clipboard-sanitized-write",
]);

export function getYouTubePartition(): string {
  return app.isPackaged ? "persist:youtube" : "persist:youtube-dev";
}

export async function checkIsSignedIn(ytSession: Session): Promise<boolean> {
  try {
    const cookies = await ytSession.cookies.get({
      url: "https://www.youtube.com",
    });
    return cookies.some(
      (cookie) =>
        AUTH_COOKIE_NAMES.has(cookie.name) &&
        cookie.value.trim().length > 0 &&
        cookie.value !== "DELETED",
    );
  } catch (err) {
    log.warn("Failed to inspect YouTube auth cookies", err);
    return false;
  }
}

export interface YouTubeSessionController {
  ytSession: Session;
  registerAuthWebContents: (webContentsId: number) => () => void;
  clearGoogleAuthCookies: () => Promise<void>;
  flush: () => Promise<void>;
  signOutAndClear: (reloadTarget: (url: string) => void) => Promise<void>;
  dispose: () => void;
}

/**
 * Configure persistent Electron session for YouTube + Google Account login:
 * - Clean Electron tokens from User-Agent and fallback UA
 * - Switch auth windows to platform-appropriate Firefox UA with stripped Sec-CH-UA* headers
 * - Keep standard YouTube views on a clean Chrome profile with matching Client Hints
 * - Debounced cookie store flushing for macOS restart persistence
 */
export function configureYouTubeSession(
  onAuthChanged: (isSignedIn: boolean) => void,
): YouTubeSessionController {
  const ytSession = session.fromPartition(getYouTubePartition());
  const authWebContentsIds = new Set<number>();
  const authUserAgent = getFirefoxAuthUserAgent();

  const rawUA = ytSession.getUserAgent();
  const cleanChromeUA = cleanUserAgent(rawUA, [
    "youtube-desktop",
    "YouTube Desktop",
    "YouTubeDesktop",
    app.getName(),
  ]);
  if (cleanChromeUA) {
    app.userAgentFallback = cleanChromeUA;
    if (cleanChromeUA !== rawUA) {
      ytSession.setUserAgent(cleanChromeUA);
    }
  }

  ytSession.webRequest.onBeforeSendHeaders((details, callback) => {
    if (
      details.webContentsId !== undefined &&
      authWebContentsIds.has(details.webContentsId)
    ) {
      callback({
        cancel: false,
        requestHeaders: applyAuthRequestHeaders(
          details.requestHeaders,
          authUserAgent,
        ),
      });
      return;
    }

    if (cleanChromeUA) {
      callback({
        cancel: false,
        requestHeaders: applyChromeRequestHeaders(
          details.requestHeaders,
          cleanChromeUA,
          process.versions.chrome,
        ),
      });
      return;
    }

    callback({ cancel: false, requestHeaders: details.requestHeaders });
  });

  let cookieFlushTimer: NodeJS.Timeout | null = null;
  let authCheckTimer: NodeJS.Timeout | null = null;
  let lastAuthState: boolean | null = null;

  const scheduleAuthCheck = () => {
    if (authCheckTimer) clearTimeout(authCheckTimer);
    authCheckTimer = setTimeout(async () => {
      authCheckTimer = null;
      const signedIn = await checkIsSignedIn(ytSession);
      if (signedIn !== lastAuthState) {
        lastAuthState = signedIn;
        onAuthChanged(signedIn);
      }
    }, 300);
  };

  const onCookieChanged = () => {
    if (cookieFlushTimer) clearTimeout(cookieFlushTimer);
    cookieFlushTimer = setTimeout(() => {
      cookieFlushTimer = null;
      ytSession.cookies.flushStore().catch((err) => {
        log.warn("Failed to flush YouTube cookies", err);
      });
    }, 1500);
    scheduleAuthCheck();
  };

  ytSession.cookies.on("changed", onCookieChanged);

  const isYouTubeOrigin = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      return parsed.protocol === "https:" && isYouTubeHost(parsed.hostname);
    } catch {
      return false;
    }
  };

  ytSession.setPermissionCheckHandler(
    (_webContents, permission, requestingOrigin) => {
      if (
        ALLOWED_YOUTUBE_PERMISSIONS.has(permission) &&
        isYouTubeOrigin(requestingOrigin)
      ) {
        return true;
      }
      return false;
    },
  );

  ytSession.setPermissionRequestHandler(
    (webContents, permission, callback, details) => {
      const origin = details?.requestingUrl || webContents.getURL();
      if (!isYouTubeOrigin(origin)) {
        callback(false);
        return;
      }
      if (ALLOWED_YOUTUBE_PERMISSIONS.has(permission)) {
        callback(true);
        return;
      }
      if (permission === "media") {
        const mediaTypes =
          details &&
          "mediaTypes" in details &&
          Array.isArray(details.mediaTypes)
            ? details.mediaTypes
            : [];
        const hasAudio = mediaTypes.includes("audio");
        const hasVideo = mediaTypes.includes("video");
        const requestedLabel =
          hasAudio && hasVideo
            ? "麦克风和摄像头"
            : hasAudio
              ? "麦克风"
              : hasVideo
                ? "摄像头"
                : "麦克风/摄像头";
        const parent =
          BrowserWindow.fromWebContents(webContents) ??
          BrowserWindow.getFocusedWindow() ??
          undefined;
        const options: Electron.MessageBoxOptions = {
          type: "question",
          buttons: ["拒绝", "允许"],
          defaultId: 0,
          cancelId: 0,
          title: "媒体设备权限请求",
          message: `YouTube 请求访问您的${requestedLabel}，是否允许？`,
          detail: origin,
        };
        const prompt = parent
          ? dialog.showMessageBox(parent, options)
          : dialog.showMessageBox(options);
        prompt
          .then(({ response }) => callback(response === 1))
          .catch(() => callback(false));
        return;
      }
      callback(false);
    },
  );

  scheduleAuthCheck();

  const flush = async () => {
    if (cookieFlushTimer) {
      clearTimeout(cookieFlushTimer);
      cookieFlushTimer = null;
    }
    try {
      await Promise.allSettled([
        ytSession.cookies.flushStore(),
        Promise.resolve(ytSession.flushStorageData()),
      ]);
    } catch (err) {
      log.warn("Failed to flush YouTube session", err);
    }
  };

  const signOutAndClear = async (reloadTarget: (url: string) => void) => {
    try {
      await ytSession.clearStorageData({
        storages: [
          "cookies",
          "localstorage",
          "indexdb",
          "serviceworkers",
          "cachestorage",
        ],
      });
      await ytSession.clearCache();
      await flush();
      lastAuthState = false;
      onAuthChanged(false);
      reloadTarget(YOUTUBE_HOME_URL);
    } catch (err) {
      log.warn("Failed to clear YouTube session", err);
    }
  };

  const clearGoogleAuthCookies = async () => {
    try {
      const cookies = await ytSession.cookies.get({});
      await Promise.allSettled(
        cookies
          .filter((cookie) => isGoogleAccountsHost(cookie.domain ?? ""))
          .map((cookie) => {
            const host = (cookie.domain || "accounts.google.com")
              .trim()
              .replace(/^\./, "");
            const cookiePath = cookie.path || "/";
            return ytSession.cookies.remove(
              `https://${host}${cookiePath}`,
              cookie.name,
            );
          }),
      );
      await ytSession.cookies.flushStore();
    } catch (err) {
      log.warn("Failed to clear stale Google auth cookies", err);
    }
  };

  const registerAuthWebContents = (webContentsId: number): (() => void) => {
    authWebContentsIds.add(webContentsId);
    return () => {
      authWebContentsIds.delete(webContentsId);
    };
  };

  const dispose = () => {
    if (cookieFlushTimer) {
      clearTimeout(cookieFlushTimer);
      cookieFlushTimer = null;
    }
    if (authCheckTimer) {
      clearTimeout(authCheckTimer);
      authCheckTimer = null;
    }
    authWebContentsIds.clear();
    ytSession.webRequest.onBeforeSendHeaders(null);
    ytSession.cookies.off("changed", onCookieChanged);
  };

  return {
    ytSession,
    registerAuthWebContents,
    clearGoogleAuthCookies,
    flush,
    signOutAndClear,
    dispose,
  };
}
