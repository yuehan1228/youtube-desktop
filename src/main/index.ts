import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  protocol,
  shell,
  WebContentsView,
  type WebContents,
} from "electron";
import log from "electron-log";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import {
  IPC_CHANNELS,
  type AppTopbarState,
  type LoadErrorInfo,
  type PersistedConfig,
  type UpdateInfo,
} from "~shared/types";
import {
  getFirefoxAuthUserAgent,
  GOOGLE_ACCOUNT_CHOOSER_URL,
  GOOGLE_SIGNIN_URL,
  isAllowedInAppUrl,
  isGoogleAccountManagementHost,
  isGoogleAuthHost,
  isGoogleAuthUrl,
  isSafeExternalUrl,
  isYouTubeHost,
  isYouTubeVideoUrl,
  normalizeYouTubeDeepLink,
  YOUTUBE_HOME_URL,
} from "./domains";
import { attachContextMenu, buildApplicationMenu } from "./menu";
import {
  checkIsSignedIn,
  configureYouTubeSession,
  getYouTubePartition,
  type YouTubeSessionController,
} from "./session";
import {
  getSafeWindowBounds,
  loadConfig,
  saveConfig,
  shouldPersistUrl,
} from "./store";
import { checkForUpdates } from "./updater";
import { GITHUB_RELEASES_PAGE_URL } from "./version";

declare const TOPBAR_VITE_DEV_SERVER_URL: string | undefined;
declare const TOPBAR_VITE_NAME: string;

const TOPBAR_HEIGHT = 38;
const MAX_VIEW_STACK_DEPTH = 3;

let mainWindow: BrowserWindow | null = null;
let authWindow: BrowserWindow | null = null;
let viewStack: WebContentsView[] = [];
let sessionController: YouTubeSessionController | null = null;
let persistedConfig: PersistedConfig = {
  zoomFactor: 1,
  restoreLastUrl: true,
  alwaysOnTop: false,
};

let isQuitting = false;
let didFlushBeforeQuit = false;
let isHtmlFullscreen = false;
let isSignedInState = false;
let isLoadingState = false;
let currentLoadError: LoadErrorInfo | null = null;
let pendingDeepLinkUrl: string | null = null;
let availableUpdate: UpdateInfo | null = null;
let isCheckingUpdates = false;
let isOpeningAuthWindow = false;
let pendingAuthTargetUrl: string | null = null;
let createMainWindowPromise: Promise<void> | null = null;
let startupUpdateTimer: NodeJS.Timeout | null = null;

function openSafeExternal(rawUrl: string): void {
  if (isSafeExternalUrl(rawUrl)) {
    shell.openExternal(rawUrl).catch((err) => {
      log.warn("Failed to open external URL", rawUrl, err);
    });
  }
}

function getTargetUrl(rawUrl: string): string {
  return normalizeYouTubeDeepLink(rawUrl) ?? YOUTUBE_HOME_URL;
}

function getAppIconPath(): string | undefined {
  if (process.platform !== "linux") return undefined;
  const candidate = app.isPackaged
    ? path.join(process.resourcesPath, "icon.png")
    : path.join(app.getAppPath(), "assets", "icon.png");
  return fsSync.existsSync(candidate) ? candidate : undefined;
}

function getActiveView(): WebContentsView | null {
  return viewStack.length > 0 ? viewStack[viewStack.length - 1] : null;
}

function getActiveWebContents(): WebContents | null {
  const active = getActiveView();
  return active && !active.webContents.isDestroyed() ? active.webContents : null;
}

function persistUrlIfAllowed(url: string): void {
  if (shouldPersistUrl(url)) {
    persistedConfig = { ...persistedConfig, lastUrl: url };
    saveConfig(persistedConfig);
  }
}

function canNavigateBack(): boolean {
  const wc = getActiveWebContents();
  if (!wc) return false;
  return wc.navigationHistory.canGoBack() || viewStack.length > 1;
}

function canNavigateForward(): boolean {
  const wc = getActiveWebContents();
  if (!wc) return false;
  return wc.navigationHistory.canGoForward();
}

function buildState(): AppTopbarState {
  const wc = getActiveWebContents();
  const currentUrl = wc ? wc.getURL() : YOUTUBE_HOME_URL;
  const title = wc ? wc.getTitle() || "YouTube" : "YouTube";

  return {
    title,
    url: currentUrl,
    canGoBack: canNavigateBack(),
    canGoForward: canNavigateForward(),
    isLoading: isLoadingState,
    isSignedIn: isSignedInState,
    isAuthPage: isGoogleAuthUrl(currentUrl),
    alwaysOnTop: mainWindow ? mainWindow.isAlwaysOnTop() : false,
    zoomPercent: Math.round(persistedConfig.zoomFactor * 100),
    loadError: currentLoadError,
    availableUpdate,
    platform: process.platform,
  };
}

function broadcastState(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const state = buildState();
  mainWindow.setTitle(state.title || "YouTube Desktop");
  mainWindow.webContents.send(IPC_CHANNELS.STATE_UPDATED, state);
}

function layoutYouTubeView(): void {
  const active = getActiveView();
  if (!mainWindow || mainWindow.isDestroyed() || !active) return;
  if (currentLoadError !== null) {
    active.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    return;
  }
  const bounds = mainWindow.getContentBounds();
  const isFullscreen = mainWindow.isFullScreen() || isHtmlFullscreen;
  const y = isFullscreen ? 0 : TOPBAR_HEIGHT;
  active.setBounds({
    x: 0,
    y,
    width: Math.max(0, bounds.width),
    height: Math.max(0, bounds.height - y),
  });
}

function persistBounds(): void {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isFullScreen()) {
    return;
  }
  const isMaximized = mainWindow.isMaximized();
  const bounds = mainWindow.getNormalBounds();
  persistedConfig = {
    ...persistedConfig,
    windowBounds: {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      isMaximized,
    },
  };
  saveConfig(persistedConfig);
}

function applyZoomFactor(nextFactor: number): void {
  const clamped = Math.min(2, Math.max(0.5, Math.round(nextFactor * 10) / 10));
  persistedConfig = { ...persistedConfig, zoomFactor: clamped };
  for (const view of viewStack) {
    if (!view.webContents.isDestroyed()) {
      view.webContents.setZoomFactor(clamped);
    }
  }
  saveConfig(persistedConfig);
  broadcastState();
}

function isBlankPopupUrl(url: string): boolean {
  return url === "" || url === "about:blank";
}

function isAuthPopupUrl(url: string): boolean {
  return isBlankPopupUrl(url) || isGoogleAuthUrl(url);
}

function registerAuthWebContentsForWindow(wc: WebContents): void {
  const unregister = sessionController?.registerAuthWebContents(wc.id);
  wc.once("destroyed", () => unregister?.());
  wc.setUserAgent(getFirefoxAuthUserAgent());
}

function attachDeferredBlankPopupRules(
  childWindow: BrowserWindow,
  partition: string,
  navigatePrimary?: (url: string) => void,
): void {
  const childWc = childWindow.webContents;
  let promotedToAuth = false;

  const promoteIfAuth = (targetUrl: string) => {
    if (!promotedToAuth && isGoogleAuthUrl(targetUrl)) {
      promotedToAuth = true;
      registerAuthWebContentsForWindow(childWc);
    }
  };

  const handleNavigation = (event: Electron.Event, url: string) => {
    if (!isAllowedInAppUrl(url)) {
      event.preventDefault();
      openSafeExternal(url);
      if (isBlankPopupUrl(childWc.getURL()) && !childWindow.isDestroyed()) {
        childWindow.close();
      }
      return;
    }
    promoteIfAuth(url);
  };

  childWc.on("will-navigate", handleNavigation);
  childWc.on("will-redirect", (event, url) => {
    if (!event.isMainFrame) return;
    handleNavigation(event, url);
  });

  childWc.setWindowOpenHandler(({ url }) => {
    if (isAuthPopupUrl(url)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 520,
          height: 700,
          ...(isGoogleAuthUrl(url) || promotedToAuth
            ? { title: "Google 登录" }
            : {}),
          icon: getAppIconPath(),
          autoHideMenuBar: true,
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            partition,
          },
        },
      };
    }

    if (!promotedToAuth) {
      try {
        const parsed = new URL(url);
        if (isYouTubeHost(parsed.hostname)) {
          navigatePrimary?.(url);
          return { action: "deny" };
        }
      } catch {
        // Fall through to external handling.
      }
    }

    openSafeExternal(url);
    return { action: "deny" };
  });

  childWc.on("did-create-window", (nestedWindow, details) => {
    if (promotedToAuth || isGoogleAuthUrl(details.url)) {
      registerAuthWebContentsForWindow(nestedWindow.webContents);
      attachAuthPopupRules(nestedWindow.webContents, partition);
    } else if (isBlankPopupUrl(details.url)) {
      attachDeferredBlankPopupRules(nestedWindow, partition, navigatePrimary);
    } else {
      attachNavigationPolicy(nestedWindow.webContents, partition, {
        isPopup: true,
        navigatePrimary,
      });
    }
    attachContextMenu(nestedWindow.webContents, openSafeExternal);
  });
}

function attachNavigationPolicy(
  wc: WebContents,
  partition: string,
  options: { isPopup?: boolean; navigatePrimary?: (url: string) => void } = {},
): void {
  wc.on("will-navigate", (event, url) => {
    if (!isAllowedInAppUrl(url)) {
      event.preventDefault();
      openSafeExternal(url);
      return;
    }
    if (!options.isPopup && event.isMainFrame) {
      try {
        const parsed = new URL(url);
        if (isGoogleAuthHost(parsed.hostname)) {
          event.preventDefault();
          if (isGoogleAccountManagementHost(parsed.hostname)) {
            openSafeExternal(url);
          } else {
            void openGoogleSignInWindow(url);
          }
        }
      } catch {
        // Ignore invalid URLs.
      }
    }
  });

  wc.on("will-redirect", (event, url) => {
    if (!event.isMainFrame) return;
    if (!isAllowedInAppUrl(url)) {
      event.preventDefault();
      openSafeExternal(url);
      return;
    }
    if (!options.isPopup) {
      try {
        const parsed = new URL(url);
        if (isGoogleAuthHost(parsed.hostname)) {
          event.preventDefault();
          if (isGoogleAccountManagementHost(parsed.hostname)) {
            openSafeExternal(url);
          } else {
            void openGoogleSignInWindow(url);
          }
        }
      } catch {
        // Ignore invalid URLs.
      }
    }
  });

  wc.setWindowOpenHandler(({ url, disposition }) => {
    // Google sign-in, 2FA, and passkey flows often open about:blank or Google auth popups.
    if (isGoogleAuthUrl(url)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 520,
          height: 700,
          title: "Google 登录",
          icon: getAppIconPath(),
          autoHideMenuBar: true,
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            partition,
          },
        },
      };
    }

    if (isBlankPopupUrl(url)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 520,
          height: 700,
          icon: getAppIconPath(),
          autoHideMenuBar: true,
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            partition,
          },
        },
      };
    }

    try {
      const parsed = new URL(url);
      if (isYouTubeHost(parsed.hostname)) {
        if (
          !options.isPopup &&
          (disposition === "foreground-tab" || disposition === "background-tab") &&
          isYouTubeVideoUrl(url)
        ) {
          openVideoLayer(url);
          return { action: "deny" };
        }
        if (disposition === "new-window" && !options.isPopup) {
          return {
            action: "allow",
            overrideBrowserWindowOptions: {
              width: 1120,
              height: 760,
              icon: getAppIconPath(),
              autoHideMenuBar: true,
              webPreferences: {
                sandbox: true,
                contextIsolation: true,
                nodeIntegration: false,
                partition,
              },
            },
          };
        }
        options.navigatePrimary?.(url);
        return { action: "deny" };
      }
    } catch {
      // Fall through to external handling.
    }

    openSafeExternal(url);
    return { action: "deny" };
  });

  wc.on("did-create-window", (childWindow, details) => {
    // Keep window.opener intact for auth popups while applying Firefox UA + stripped Sec-CH-UA*.
    if (isGoogleAuthUrl(details.url)) {
      registerAuthWebContentsForWindow(childWindow.webContents);
      attachAuthPopupRules(childWindow.webContents, partition);
    } else if (isBlankPopupUrl(details.url)) {
      attachDeferredBlankPopupRules(
        childWindow,
        partition,
        options.navigatePrimary,
      );
    } else {
      attachNavigationPolicy(childWindow.webContents, partition, {
        isPopup: true,
        navigatePrimary: options.navigatePrimary,
      });
    }
    attachContextMenu(childWindow.webContents, openSafeExternal);
  });
}

function attachAuthPopupRules(wc: WebContents, partition: string): void {
  const isHttpsUrl = (rawUrl: string): boolean => {
    try {
      return new URL(rawUrl).protocol === "https:";
    } catch {
      return false;
    }
  };

  wc.on("will-navigate", (event, url) => {
    if (!isHttpsUrl(url)) {
      event.preventDefault();
      openSafeExternal(url);
    }
  });

  wc.on("will-redirect", (event, url) => {
    if (!event.isMainFrame) return;
    if (!isHttpsUrl(url)) {
      event.preventDefault();
      openSafeExternal(url);
    }
  });

  wc.setWindowOpenHandler(({ url }) => {
    if (isAuthPopupUrl(url)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 520,
          height: 700,
          title: "Google 登录",
          icon: getAppIconPath(),
          autoHideMenuBar: true,
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            partition,
          },
        },
      };
    }

    openSafeExternal(url);
    return { action: "deny" };
  });

  wc.on("did-create-window", (childWindow) => {
    registerAuthWebContentsForWindow(childWindow.webContents);
    attachAuthPopupRules(childWindow.webContents, partition);
    attachContextMenu(childWindow.webContents, openSafeExternal);
  });
}

async function openGoogleSignInWindow(targetUrl: string): Promise<void> {
  const authUserAgent = getFirefoxAuthUserAgent();
  if (authWindow && !authWindow.isDestroyed()) {
    authWindow.show();
    authWindow.focus();
    const currentUrl = authWindow.webContents.getURL();
    if (targetUrl && currentUrl !== targetUrl) {
      authWindow.webContents
        .loadURL(targetUrl, { userAgent: authUserAgent })
        .catch((err) => {
          log.warn("Failed to reload Google auth window", targetUrl, err);
        });
    }
    return;
  }

  if (isOpeningAuthWindow) {
    pendingAuthTargetUrl = targetUrl;
    return;
  }

  isOpeningAuthWindow = true;
  let win: BrowserWindow | null = null;
  let finalTargetUrl = targetUrl;

  try {
    if (!isSignedInState && sessionController) {
      await sessionController.clearGoogleAuthCookies();
    }

    if (isQuitting || !mainWindow || mainWindow.isDestroyed()) {
      return;
    }
    if (authWindow && !authWindow.isDestroyed()) {
      authWindow.show();
      authWindow.focus();
      return;
    }

    finalTargetUrl = pendingAuthTargetUrl ?? targetUrl;
    const partition = getYouTubePartition();
    win = new BrowserWindow({
      width: 520,
      height: 700,
      parent: mainWindow,
      title: "登录 Google 账号",
      icon: getAppIconPath(),
      backgroundColor: "#ffffff",
      autoHideMenuBar: true,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        partition,
      },
    });
    authWindow = win;

    registerAuthWebContentsForWindow(win.webContents);

    attachAuthPopupRules(win.webContents, partition);
    attachContextMenu(win.webContents, openSafeExternal);

    let completingAuth = false;
    win.webContents.on("did-navigate", async (_event, url) => {
      if (completingAuth) return;
      try {
        const parsed = new URL(url);
        if (isYouTubeHost(parsed.hostname) && !isGoogleAuthUrl(url)) {
          completingAuth = true;
          if (sessionController) {
            await sessionController.flush();
            isSignedInState = await checkIsSignedIn(sessionController.ytSession);
          }
          clearStackedViewsToRoot();
          loadUrlInYouTubeView(url);
          if (win && !win.isDestroyed()) {
            win.close();
          }
          mainWindow?.show();
          mainWindow?.focus();
          broadcastState();
        }
      } catch {
        // Ignore unparseable URLs.
      }
    });

    win.on("closed", async () => {
      if (authWindow === win) {
        authWindow = null;
      }
      if (sessionController) {
        isSignedInState = await checkIsSignedIn(sessionController.ytSession);
      }
      broadcastState();
    });
  } finally {
    isOpeningAuthWindow = false;
    pendingAuthTargetUrl = null;
  }

  if (!win || win.isDestroyed()) return;
  try {
    await win.loadURL(finalTargetUrl, { userAgent: authUserAgent });
  } catch (err) {
    log.warn("Failed to load Google sign-in window", finalTargetUrl, err);
  }
}

function pauseViewPlayback(view: WebContentsView): void {
  const wc = view.webContents;
  if (wc.isDestroyed()) return;
  const pauseScript = `
    (() => {
      if (document.pictureInPictureElement) {
        document.exitPictureInPicture().catch(() => {});
      }
      for (const media of document.querySelectorAll("video, audio")) {
        try {
          media.pause();
        } catch {}
      }
    })();
  `;
  wc.executeJavaScript(pauseScript, true).catch(() => {});
}

function pauseAllPlayback(): void {
  for (const view of viewStack) {
    pauseViewPlayback(view);
  }
}

function setAllViewsMuted(muted: boolean): void {
  const active = getActiveView();
  for (const view of viewStack) {
    if (view.webContents.isDestroyed()) continue;
    if (muted) {
      view.webContents.setAudioMuted(true);
    } else {
      view.webContents.setAudioMuted(view !== active);
    }
  }
}

function disposeView(view: WebContentsView): void {
  if (!view.webContents.isDestroyed()) {
    view.webContents.setAudioMuted(true);
    pauseViewPlayback(view);
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.contentView.removeChildView(view);
    } catch {
      // View may already be detached.
    }
  }
  if (!view.webContents.isDestroyed()) {
    view.webContents.close({ waitForBeforeUnload: false });
  }
}

function clearStackedViewsToRoot(): void {
  while (viewStack.length > 1) {
    const popped = viewStack.pop();
    if (popped) {
      disposeView(popped);
    }
  }
  const rootView = getActiveView();
  if (rootView && mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.contentView.addChildView(rootView);
    } catch {
      // Already attached.
    }
    if (!rootView.webContents.isDestroyed()) {
      rootView.webContents.setBackgroundThrottling(false);
      rootView.webContents.setAudioMuted(!mainWindow.isVisible());
      if (rootView.webContents.isCrashed()) {
        rootView.webContents.reload();
      }
      isLoadingState = rootView.webContents.isLoading();
    } else {
      isLoadingState = false;
    }
    isHtmlFullscreen = false;
    currentLoadError = null;
    layoutYouTubeView();
    broadcastState();
  }
}

function createYouTubeView(partition: string): WebContentsView {
  const view = new WebContentsView({
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      partition,
      preload: path.join(__dirname, "../preload/youtube/youtube.cjs"),
      autoplayPolicy: "no-user-gesture-required",
    },
  });

  view.setBackgroundColor("#0f0f0f");
  const wc = view.webContents;
  wc.setZoomFactor(persistedConfig.zoomFactor);

  attachNavigationPolicy(wc, partition, {
    navigatePrimary: loadUrlInYouTubeView,
  });
  attachContextMenu(wc, openSafeExternal, {
    canGoBack: () => canNavigateBack(),
    goBack: () => navigateBack(),
    canGoForward: () => canNavigateForward(),
    goForward: () => navigateForward(),
  });

  wc.on("did-start-loading", () => {
    if (getActiveView() !== view) return;
    isLoadingState = true;
    broadcastState();
  });

  wc.on("did-stop-loading", () => {
    if (getActiveView() !== view) return;
    isLoadingState = false;
    broadcastState();
  });

  wc.on("did-navigate", (_event, url) => {
    if (getActiveView() !== view) return;
    currentLoadError = null;
    layoutYouTubeView();
    persistUrlIfAllowed(url);
    broadcastState();
  });

  wc.on("did-navigate-in-page", (_event, url) => {
    if (getActiveView() !== view) return;
    persistUrlIfAllowed(url);
    broadcastState();
  });

  wc.on("page-title-updated", () => {
    if (getActiveView() !== view) return;
    broadcastState();
  });

  wc.on(
    "did-fail-load",
    (_event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
      if (getActiveView() !== view) return;
      if (!isMainFrame || errorCode === -3) return;
      currentLoadError = { code: errorCode, description: errorDescription };
      isLoadingState = false;
      layoutYouTubeView();
      broadcastState();
    },
  );

  wc.on("render-process-gone", (_event, details) => {
    log.error("YouTube render process gone", details.reason, details.exitCode);
    if (getActiveView() !== view) return;
    currentLoadError = {
      code: details.exitCode,
      description: `渲染进程异常退出 (${details.reason})`,
    };
    isLoadingState = false;
    layoutYouTubeView();
    broadcastState();
  });

  wc.on("enter-html-full-screen", () => {
    if (getActiveView() !== view) return;
    isHtmlFullscreen = true;
    layoutYouTubeView();
  });

  wc.on("leave-html-full-screen", () => {
    if (getActiveView() !== view) return;
    isHtmlFullscreen = false;
    layoutYouTubeView();
  });

  wc.on("did-finish-load", () => {
    if (getActiveView() !== view) return;
    if (mainWindow?.isFocused()) {
      focusYouTubeView();
    }
  });

  return view;
}

function openVideoLayer(url: string): void {
  if (!isAllowedInAppUrl(url) || !isYouTubeVideoUrl(url)) return;
  const current = getActiveView();
  if (!mainWindow || mainWindow.isDestroyed() || !current) return;

  pauseViewPlayback(current);
  if (!current.webContents.isDestroyed()) {
    current.webContents.setAudioMuted(true);
  }

  if (viewStack.length >= MAX_VIEW_STACK_DEPTH) {
    if (!current.webContents.isDestroyed()) {
      current.webContents.setAudioMuted(false);
    }
    loadUrlInYouTubeView(url);
    return;
  }

  if (!current.webContents.isDestroyed()) {
    current.webContents.setBackgroundThrottling(true);
  }
  const nextView = createYouTubeView(getYouTubePartition());
  try {
    mainWindow.contentView.removeChildView(current);
  } catch {
    // Ignore if already detached.
  }

  viewStack.push(nextView);
  mainWindow.contentView.addChildView(nextView);

  isHtmlFullscreen = false;
  currentLoadError = null;
  isLoadingState = true;
  layoutYouTubeView();

  nextView.webContents.loadURL(url).catch((err) => {
    log.warn("Failed to load URL in layered video view", url, err);
  });
  focusYouTubeView();
  broadcastState();
}

function navigateBack(): void {
  const wc = getActiveWebContents();
  if (!wc) return;

  if (wc.navigationHistory.canGoBack()) {
    wc.navigationHistory.goBack();
    return;
  }

  if (viewStack.length > 1 && mainWindow && !mainWindow.isDestroyed()) {
    const popped = viewStack.pop();
    if (popped) {
      disposeView(popped);
    }

    isHtmlFullscreen = false;
    currentLoadError = null;

    const prevWc = getActiveWebContents();
    const prev = getActiveView();
    if (prev && prevWc) {
      mainWindow.contentView.addChildView(prev);
      prevWc.setBackgroundThrottling(false);
      prevWc.setAudioMuted(!mainWindow.isVisible());
      if (prevWc.isCrashed()) {
        prevWc.reload();
      }
      isLoadingState = prevWc.isLoading();
      persistUrlIfAllowed(prevWc.getURL());
      layoutYouTubeView();
      focusYouTubeView();
      broadcastState();
    } else {
      isLoadingState = false;
    }
  }
}

function navigateForward(): void {
  const wc = getActiveWebContents();
  if (wc && wc.navigationHistory.canGoForward()) {
    wc.navigationHistory.goForward();
  }
}

function loadUrlInYouTubeView(url: string): void {
  const wc = getActiveWebContents();
  if (!wc) return;
  currentLoadError = null;
  layoutYouTubeView();
  wc.loadURL(url).catch((err) => {
    log.warn("Failed to load URL in YouTube view", url, err);
  });
}

async function promptSignOut(): Promise<void> {
  if (!mainWindow || !sessionController) return;
  const { response } = await dialog.showMessageBox(mainWindow, {
    type: "question",
    buttons: ["退出登录", "取消"],
    defaultId: 0,
    cancelId: 1,
    title: "退出 Google 账号",
    message: "确定要退出登录并清除本地 YouTube 会话与 Cookie 吗？",
  });
  if (response === 0) {
    if (authWindow && !authWindow.isDestroyed()) {
      authWindow.close();
    }
    clearStackedViewsToRoot();
    await sessionController.signOutAndClear(loadUrlInYouTubeView);
  }
}

function focusYouTubeView(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const wc = getActiveWebContents();
  if (!wc) return;
  if (currentLoadError !== null) return;
  if (authWindow && !authWindow.isDestroyed() && authWindow.isFocused()) return;
  wc.focus();
}

async function togglePictureInPicture(): Promise<void> {
  const wc = getActiveWebContents();
  if (!wc || currentLoadError !== null) {
    return;
  }
  const pipScript = `
    (async () => {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return "exited";
      }
      const videos = Array.from(document.querySelectorAll("video"));
      const active =
        videos.find((v) => !v.paused && v.readyState >= 1 && v.videoWidth > 0) ||
        (() => {
          const main = document.querySelector("video.html5-main-video");
          return main && main.readyState >= 1 && main.videoWidth > 0 ? main : null;
        })() ||
        videos.find((v) => v.readyState >= 1 && v.videoWidth > 0) ||
        videos.find((v) => v.readyState >= 1 || Boolean(v.currentSrc));
      if (!active || typeof active.requestPictureInPicture !== "function") {
        return "no-video";
      }
      active.disablePictureInPicture = false;
      active.removeAttribute("disablepictureinpicture");
      await active.requestPictureInPicture();
      return "entered";
    })();
  `;
  try {
    await wc.executeJavaScript(pipScript, true);
  } catch (err) {
    log.warn("Failed to toggle Picture-in-Picture", err);
  }
}

function showSignedInAccountMenu(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const accountMenu = Menu.buildFromTemplate([
    { label: "Google 账号已登录", enabled: false },
    { type: "separator" },
    {
      label: "切换 / 添加 Google 账号...",
      click: () => {
        void openGoogleSignInWindow(GOOGLE_ACCOUNT_CHOOSER_URL);
      },
    },
    {
      label: "管理 Google 账号",
      click: () => {
        openSafeExternal("https://myaccount.google.com/");
      },
    },
    { type: "separator" },
    {
      label: "退出登录并清除会话",
      click: () => {
        void promptSignOut();
      },
    },
  ]);
  accountMenu.popup({
    window: mainWindow,
    callback: () => focusYouTubeView(),
  });
}

async function showUpdateDialog(info: UpdateInfo): Promise<void> {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const isLinux = process.platform === "linux";
  const hasDirectInstaller = info.downloadUrl !== info.releaseUrl;
  const detailParts: string[] = [];
  if (info.notes) {
    detailParts.push(info.notes);
  }
  detailParts.push(
    hasDirectInstaller
      ? isLinux
        ? "下载新版 DEB 安装包并覆盖安装（如 sudo apt install ./YouTube-Desktop-*.deb）后，已登录的 Google 账号和设置会自动保留。"
        : "下载新版 DMG 覆盖安装到 Applications 后，已登录的 Google 账号和设置会自动保留。"
      : "当前系统架构暂无匹配的直链安装包，可前往 GitHub Releases 页面查看并下载。",
  );

  const buttons = hasDirectInstaller
    ? [
        isLinux ? "下载 DEB" : "下载 DMG",
        "查看更新日志",
        "忽略此版本",
        "稍后提醒",
      ]
    : ["前往 Releases 页面", "忽略此版本", "稍后提醒"];

  const { response } = await dialog.showMessageBox(mainWindow, {
    type: "info",
    title: "发现新版本",
    message: `发现新版本 v${info.version}（当前版本 v${app.getVersion()}）`,
    detail: detailParts.join("\n\n"),
    buttons,
    defaultId: 0,
    cancelId: buttons.length - 1,
  });

  if (hasDirectInstaller) {
    if (response === 0) {
      openSafeExternal(info.downloadUrl);
    } else if (response === 1) {
      openSafeExternal(info.releaseUrl);
    } else if (response === 2) {
      persistedConfig = {
        ...persistedConfig,
        ignoredUpdateVersion: info.version,
      };
      saveConfig(persistedConfig);
      availableUpdate = null;
      broadcastState();
    }
  } else if (response === 0) {
    openSafeExternal(info.releaseUrl);
  } else if (response === 1) {
    persistedConfig = {
      ...persistedConfig,
      ignoredUpdateVersion: info.version,
    };
    saveConfig(persistedConfig);
    availableUpdate = null;
    broadcastState();
  }
  focusYouTubeView();
}

async function runUpdateCheck(manual: boolean): Promise<void> {
  if (isCheckingUpdates) return;
  isCheckingUpdates = true;
  try {
    const result = await checkForUpdates(app.getVersion());
    if (result.status === "update-available") {
      if (
        !manual &&
        persistedConfig.ignoredUpdateVersion === result.info.version
      ) {
        return;
      }
      availableUpdate = result.info;
      broadcastState();
      if (manual) {
        await showUpdateDialog(result.info);
      }
      return;
    }

    if (result.status === "up-to-date") {
      availableUpdate = null;
      broadcastState();
      if (manual && mainWindow && !mainWindow.isDestroyed()) {
        await dialog.showMessageBox(mainWindow, {
          type: "info",
          title: "当前已是最新版本",
          message: `当前版本 v${app.getVersion()} 已是最新。`,
          buttons: ["好的"],
        });
        focusYouTubeView();
      }
      return;
    }

    log.warn("Update check returned error:", result.errorMessage);
    if (manual && mainWindow && !mainWindow.isDestroyed()) {
      const { response } = await dialog.showMessageBox(mainWindow, {
        type: "warning",
        title: "检查更新失败",
        message: "暂时无法获取 GitHub Releases 最新版本信息。",
        detail: result.errorMessage,
        buttons: ["打开 Releases 页面", "关闭"],
        defaultId: 0,
        cancelId: 1,
      });
      if (response === 0) {
        openSafeExternal(GITHUB_RELEASES_PAGE_URL);
      }
      focusYouTubeView();
    }
  } finally {
    isCheckingUpdates = false;
  }
}

function refreshMenu(): void {
  const menu = buildApplicationMenu({
    checkForUpdates: () => {
      void runUpdateCheck(true);
    },
    signIn: () => {
      void openGoogleSignInWindow(
        isSignedInState ? GOOGLE_ACCOUNT_CHOOSER_URL : GOOGLE_SIGNIN_URL,
      );
    },
    signOut: () => promptSignOut(),
    reload: () => {
      currentLoadError = null;
      layoutYouTubeView();
      getActiveWebContents()?.reload();
    },
    forceReload: () => {
      currentLoadError = null;
      layoutYouTubeView();
      getActiveWebContents()?.reloadIgnoringCache();
    },
    goBack: () => navigateBack(),
    goForward: () => navigateForward(),
    goHome: () => {
      clearStackedViewsToRoot();
      loadUrlInYouTubeView(YOUTUBE_HOME_URL);
    },
    copyCurrentUrl: () => {
      const current = getActiveWebContents()?.getURL();
      if (current) clipboard.writeText(current);
    },
    openInBrowser: () => {
      const current = getActiveWebContents()?.getURL();
      if (current) openSafeExternal(current);
    },
    zoomIn: () => applyZoomFactor(persistedConfig.zoomFactor + 0.1),
    zoomOut: () => applyZoomFactor(persistedConfig.zoomFactor - 0.1),
    zoomReset: () => applyZoomFactor(1),
    toggleAlwaysOnTop: () => {
      if (!mainWindow) return;
      const next = !mainWindow.isAlwaysOnTop();
      mainWindow.setAlwaysOnTop(next);
      persistedConfig = { ...persistedConfig, alwaysOnTop: next };
      saveConfig(persistedConfig);
      refreshMenu();
      broadcastState();
    },
    togglePip: () => {
      void togglePictureInPicture();
    },
    toggleDevTools: () => {
      const wc = getActiveWebContents();
      if (!wc) return;
      if (wc.isDevToolsOpened()) {
        wc.closeDevTools();
      } else {
        wc.openDevTools({ mode: "detach" });
      }
    },
    getAlwaysOnTop: () => mainWindow?.isAlwaysOnTop() ?? false,
  });

  Menu.setApplicationMenu(menu);
}

async function createMainWindow(): Promise<void> {
  if (mainWindow && !mainWindow.isDestroyed()) return;
  if (createMainWindowPromise) return createMainWindowPromise;

  createMainWindowPromise = (async () => {
    persistedConfig = loadConfig();
    const bounds = getSafeWindowBounds(persistedConfig.windowBounds);
    const partition = getYouTubePartition();

    if (!sessionController) {
      sessionController = configureYouTubeSession((signedIn) => {
        isSignedInState = signedIn;
        broadcastState();
      });
    }
    isSignedInState = await checkIsSignedIn(sessionController.ytSession);
    if (isQuitting) return;

    mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 900,
    minHeight: 600,
    title: "YouTube Desktop",
    icon: getAppIconPath(),
    backgroundColor: "#0f0f0f",
    autoHideMenuBar: process.platform !== "darwin",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition:
      process.platform === "darwin" ? { x: 14, y: 11 } : undefined,
    alwaysOnTop: persistedConfig.alwaysOnTop,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "../preload/topbar/topbar.cjs"),
    },
  });

  if (persistedConfig.windowBounds?.isMaximized) {
    mainWindow.maximize();
  }

  const rootView = createYouTubeView(partition);
  viewStack = [rootView];
  mainWindow.contentView.addChildView(rootView);
  layoutYouTubeView();

  mainWindow.on("resize", layoutYouTubeView);
  mainWindow.on("enter-full-screen", layoutYouTubeView);
  mainWindow.on("leave-full-screen", layoutYouTubeView);
  mainWindow.on("swipe", (_event, direction) => {
    if (direction === "right") {
      navigateBack();
    } else if (direction === "left") {
      navigateForward();
    }
  });
  mainWindow.on("focus", () => {
    setImmediate(focusYouTubeView);
  });
  mainWindow.on("show", () => {
    setAllViewsMuted(false);
    setImmediate(focusYouTubeView);
  });

  let boundsSaveTimer: NodeJS.Timeout | null = null;
  const scheduleBoundsSave = () => {
    if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
    boundsSaveTimer = setTimeout(() => {
      boundsSaveTimer = null;
      persistBounds();
    }, 400);
  };
  mainWindow.on("move", scheduleBoundsSave);
  mainWindow.on("resize", scheduleBoundsSave);

  mainWindow.on("close", (event) => {
    if (boundsSaveTimer) {
      clearTimeout(boundsSaveTimer);
      boundsSaveTimer = null;
    }
    persistBounds();

    if (process.platform === "darwin" && !isQuitting) {
      event.preventDefault();
      setAllViewsMuted(true);
      pauseAllPlayback();
      if (mainWindow?.isFullScreen()) {
        mainWindow.once("leave-full-screen", () => mainWindow?.hide());
        mainWindow.setFullScreen(false);
      } else {
        mainWindow?.hide();
      }
    }
  });

  mainWindow.on("closed", () => {
    for (const view of viewStack) {
      disposeView(view);
    }
    viewStack = [];
    mainWindow = null;
  });

  refreshMenu();

  mainWindow.webContents.on(
    "did-fail-load",
    (_event, errorCode, errorDescription, validatedURL) => {
      log.error(
        "Topbar failed to load",
        validatedURL,
        errorCode,
        errorDescription,
      );
    },
  );

  const topbarUrl =
    !app.isPackaged && TOPBAR_VITE_DEV_SERVER_URL
      ? TOPBAR_VITE_DEV_SERVER_URL
      : "ytd-app://topbar/index.html";
  try {
    await mainWindow.loadURL(topbarUrl);
  } catch (err) {
    log.error("Failed to load topbar UI", topbarUrl, err);
  }
  if (isQuitting || !mainWindow || mainWindow.isDestroyed()) return;

  const initialUrl =
    pendingDeepLinkUrl ??
    (persistedConfig.restoreLastUrl &&
    persistedConfig.lastUrl &&
    shouldPersistUrl(persistedConfig.lastUrl)
      ? persistedConfig.lastUrl
      : YOUTUBE_HOME_URL);
  pendingDeepLinkUrl = null;

  loadUrlInYouTubeView(initialUrl);
  broadcastState();

    if (startupUpdateTimer) {
      clearTimeout(startupUpdateTimer);
    }
    startupUpdateTimer = setTimeout(() => {
      startupUpdateTimer = null;
      void runUpdateCheck(false);
    }, 5000);
  })().finally(() => {
    createMainWindowPromise = null;
  });

  return createMainWindowPromise;
}

function isFromMainWindow(sender: WebContents): boolean {
  return Boolean(
    mainWindow && !mainWindow.isDestroyed() && sender === mainWindow.webContents,
  );
}

function isFromActiveYouTubeView(sender: WebContents): boolean {
  const active = getActiveWebContents();
  return Boolean(active && sender === active);
}

function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.STATE_GET, (event) => {
    if (!isFromMainWindow(event.sender)) {
      throw new Error("Unauthorized IPC sender");
    }
    return buildState();
  });

  ipcMain.on(IPC_CHANNELS.NAV_BACK, (event) => {
    if (
      !isFromMainWindow(event.sender) &&
      !isFromActiveYouTubeView(event.sender)
    ) {
      return;
    }
    navigateBack();
    focusYouTubeView();
  });

  ipcMain.on(IPC_CHANNELS.NAV_FORWARD, (event) => {
    if (
      !isFromMainWindow(event.sender) &&
      !isFromActiveYouTubeView(event.sender)
    ) {
      return;
    }
    navigateForward();
    focusYouTubeView();
  });

  ipcMain.on(IPC_CHANNELS.NAV_RELOAD, (event) => {
    if (!isFromMainWindow(event.sender)) return;
    currentLoadError = null;
    layoutYouTubeView();
    getActiveWebContents()?.reload();
    focusYouTubeView();
  });

  ipcMain.on(IPC_CHANNELS.NAV_HOME, (event) => {
    if (!isFromMainWindow(event.sender)) return;
    clearStackedViewsToRoot();
    loadUrlInYouTubeView(YOUTUBE_HOME_URL);
    focusYouTubeView();
  });

  ipcMain.on(IPC_CHANNELS.NAV_SIGN_IN, (event) => {
    if (!isFromMainWindow(event.sender)) return;
    if (isSignedInState) {
      showSignedInAccountMenu();
      return;
    }
    void openGoogleSignInWindow(GOOGLE_SIGNIN_URL);
  });

  ipcMain.on(IPC_CHANNELS.NAV_COPY_URL, (event) => {
    if (!isFromMainWindow(event.sender)) return;
    const current = getActiveWebContents()?.getURL();
    if (current) clipboard.writeText(current);
    focusYouTubeView();
  });

  ipcMain.on(IPC_CHANNELS.NAV_OPEN_EXTERNAL, (event) => {
    if (!isFromMainWindow(event.sender)) return;
    const current = getActiveWebContents()?.getURL();
    if (current) openSafeExternal(current);
  });

  ipcMain.on(IPC_CHANNELS.WINDOW_TOGGLE_ALWAYS_ON_TOP, (event) => {
    if (!isFromMainWindow(event.sender)) return;
    if (!mainWindow) return;
    const next = !mainWindow.isAlwaysOnTop();
    mainWindow.setAlwaysOnTop(next);
    persistedConfig = { ...persistedConfig, alwaysOnTop: next };
    saveConfig(persistedConfig);
    refreshMenu();
    broadcastState();
    focusYouTubeView();
  });

  ipcMain.on(IPC_CHANNELS.PLAYER_TOGGLE_PIP, (event) => {
    if (!isFromMainWindow(event.sender)) return;
    void togglePictureInPicture().finally(() => {
      focusYouTubeView();
    });
  });

  ipcMain.on(IPC_CHANNELS.UPDATE_OPEN_DIALOG, (event) => {
    if (!isFromMainWindow(event.sender)) return;
    if (availableUpdate) {
      void showUpdateDialog(availableUpdate);
    }
  });

  ipcMain.on(IPC_CHANNELS.VIDEO_OPEN_LAYER, (event, rawUrl) => {
    if (!isFromActiveYouTubeView(event.sender)) return;
    if (typeof rawUrl === "string") {
      openVideoLayer(rawUrl);
    }
  });
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".js":
    case ".mjs":
      return "text/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    default:
      return "application/octet-stream";
  }
}

function registerAppProtocol(): void {
  const rendererName =
    typeof TOPBAR_VITE_NAME === "string" && TOPBAR_VITE_NAME
      ? TOPBAR_VITE_NAME
      : "topbar";
  const rendererRoot = path.resolve(__dirname, "../renderer", rendererName);

  protocol.handle("ytd-app", async (request) => {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(request.url);
    } catch {
      return new Response("Bad Request", { status: 400 });
    }

    if (parsedUrl.hostname !== "topbar") {
      return new Response("Not Found", { status: 404 });
    }

    const rawPath =
      parsedUrl.pathname === "/" || parsedUrl.pathname === ""
        ? "index.html"
        : parsedUrl.pathname.replace(/^\/+/, "");
    const filePath = path.resolve(rendererRoot, rawPath);
    const relative = path.relative(rendererRoot, filePath);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      return new Response("Forbidden", { status: 403 });
    }

    try {
      const data = await fs.readFile(filePath);
      return new Response(new Uint8Array(data), {
        status: 200,
        headers: { "content-type": getMimeType(filePath) },
      });
    } catch (err) {
      log.warn("ytd-app protocol failed to read asset", filePath, err);
      return new Response("Not Found", { status: 404 });
    }
  });
}

app.enableSandbox();
app.commandLine.appendSwitch("disable-blink-features", "AutomationControlled");

protocol.registerSchemesAsPrivileged([
  {
    scheme: "ytd-app",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.exit(0);
} else {
  app.on("second-instance", (_event, argv) => {
    const maybeUrl = argv.find((arg) => normalizeYouTubeDeepLink(arg) !== null);
    if (maybeUrl) {
      const target = getTargetUrl(maybeUrl);
      if (getActiveWebContents()) {
        clearStackedViewsToRoot();
        loadUrlInYouTubeView(target);
      } else {
        pendingDeepLinkUrl = target;
      }
    }
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      setImmediate(focusYouTubeView);
    }
  });

  app.on("open-url", (event, url) => {
    event.preventDefault();
    const target = normalizeYouTubeDeepLink(url);
    if (!target) return;
    if (getActiveWebContents()) {
      clearStackedViewsToRoot();
      loadUrlInYouTubeView(target);
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
        setImmediate(focusYouTubeView);
      }
    } else {
      pendingDeepLinkUrl = target;
    }
  });

  app.whenReady().then(async () => {
    app.setAsDefaultProtocolClient("youtubedesktop");
    app.setAboutPanelOptions({
      applicationName: "YouTube Desktop",
      applicationVersion: app.getVersion(),
      website: "https://github.com/yuehan1228/youtube-desktop",
      ...(process.platform === "linux" ? { iconPath: getAppIconPath() } : {}),
    });
    if (process.platform === "linux") {
      if (!pendingDeepLinkUrl) {
        const initialArg = process.argv
          .slice(1)
          .find((arg) => normalizeYouTubeDeepLink(arg) !== null);
        if (initialArg) {
          pendingDeepLinkUrl = getTargetUrl(initialArg);
        }
      }
    }
    registerAppProtocol();
    registerIpcHandlers();
    try {
      await createMainWindow();
    } catch (err) {
      log.error("Failed to create main window", err);
    }
  });

  app.on("activate", () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
      setImmediate(focusYouTubeView);
    } else {
      createMainWindow().catch((err) => {
        log.error("Failed to recreate main window", err);
      });
    }
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  app.on("before-quit", (event) => {
    isQuitting = true;
    setAllViewsMuted(true);
    pauseAllPlayback();
    if (startupUpdateTimer) {
      clearTimeout(startupUpdateTimer);
      startupUpdateTimer = null;
    }
    persistBounds();
    if (sessionController && !didFlushBeforeQuit) {
      event.preventDefault();
      didFlushBeforeQuit = true;
      const controller = sessionController;
      let flushTimeout: NodeJS.Timeout | null = null;
      Promise.race([
        controller.flush(),
        new Promise<void>((resolve) => {
          flushTimeout = setTimeout(resolve, 3000);
        }),
      ]).finally(() => {
        if (flushTimeout) {
          clearTimeout(flushTimeout);
          flushTimeout = null;
        }
        controller.dispose();
        if (sessionController === controller) {
          sessionController = null;
        }
        app.quit();
      });
    }
  });
}
