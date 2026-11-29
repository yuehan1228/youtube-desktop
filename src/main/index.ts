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
  FIREFOX_AUTH_UA,
  GOOGLE_ACCOUNT_CHOOSER_URL,
  GOOGLE_SIGNIN_URL,
  isAllowedInAppUrl,
  isGoogleAuthHost,
  isGoogleAuthUrl,
  isSafeExternalUrl,
  isYouTubeHost,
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

let mainWindow: BrowserWindow | null = null;
let authWindow: BrowserWindow | null = null;
let youtubeView: WebContentsView | null = null;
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

function buildState(): AppTopbarState {
  const wc = youtubeView?.webContents;
  const currentUrl = wc ? wc.getURL() : YOUTUBE_HOME_URL;
  const title = wc ? wc.getTitle() || "YouTube" : "YouTube";

  return {
    title,
    url: currentUrl,
    canGoBack: wc ? wc.navigationHistory.canGoBack() : false,
    canGoForward: wc ? wc.navigationHistory.canGoForward() : false,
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
  if (!mainWindow || mainWindow.isDestroyed() || !youtubeView) return;
  if (currentLoadError !== null) {
    youtubeView.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    return;
  }
  const bounds = mainWindow.getContentBounds();
  const isFullscreen = mainWindow.isFullScreen() || isHtmlFullscreen;
  const y = isFullscreen ? 0 : TOPBAR_HEIGHT;
  youtubeView.setBounds({
    x: 0,
    y,
    width: Math.max(0, bounds.width),
    height: Math.max(0, bounds.height - y),
  });
}

function persistBounds(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const bounds = mainWindow.getBounds();
  persistedConfig = {
    ...persistedConfig,
    windowBounds: {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      isMaximized: mainWindow.isMaximized(),
    },
  };
  saveConfig(persistedConfig);
}

function applyZoomFactor(nextFactor: number): void {
  const clamped = Math.min(2, Math.max(0.5, Math.round(nextFactor * 10) / 10));
  persistedConfig = { ...persistedConfig, zoomFactor: clamped };
  youtubeView?.webContents.setZoomFactor(clamped);
  saveConfig(persistedConfig);
  broadcastState();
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
          void openGoogleSignInWindow(url);
        }
      } catch {
        // Ignore invalid URLs.
      }
    }
  });

  wc.on("will-redirect", (event, url) => {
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
          void openGoogleSignInWindow(url);
        }
      } catch {
        // Ignore invalid URLs.
      }
    }
  });

  wc.setWindowOpenHandler(({ url, disposition }) => {
    // Google sign-in, 2FA, and passkey flows often open about:blank or Google auth popups.
    if (url === "" || url === "about:blank" || isGoogleAuthUrl(url)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 520,
          height: 700,
          title: "Google 登录",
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
        if (disposition === "new-window" && !options.isPopup) {
          return {
            action: "allow",
            overrideBrowserWindowOptions: {
              width: 1120,
              height: 760,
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

  wc.on("did-create-window", (childWindow) => {
    attachNavigationPolicy(childWindow.webContents, partition, {
      isPopup: true,
      navigatePrimary: options.navigatePrimary,
    });
    attachContextMenu(childWindow.webContents, openSafeExternal);
  });
}

function attachAuthPopupRules(wc: WebContents, partition: string): void {
  wc.on("will-navigate", (event, url) => {
    if (!isAllowedInAppUrl(url)) {
      event.preventDefault();
      openSafeExternal(url);
    }
  });

  wc.on("will-redirect", (event, url) => {
    if (!isAllowedInAppUrl(url)) {
      event.preventDefault();
      openSafeExternal(url);
    }
  });

  wc.setWindowOpenHandler(({ url }) => {
    if (url === "" || url === "about:blank" || isGoogleAuthUrl(url)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 520,
          height: 700,
          title: "Google 登录",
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
    const unregisterChild = sessionController?.registerAuthWebContents(
      childWindow.webContents.id,
    );
    childWindow.webContents.once("destroyed", () => unregisterChild?.());
    childWindow.webContents.setUserAgent(FIREFOX_AUTH_UA);
    attachAuthPopupRules(childWindow.webContents, partition);
    attachContextMenu(childWindow.webContents, openSafeExternal);
  });
}

async function openGoogleSignInWindow(targetUrl: string): Promise<void> {
  if (authWindow && !authWindow.isDestroyed()) {
    authWindow.show();
    authWindow.focus();
    const currentUrl = authWindow.webContents.getURL();
    if (targetUrl && currentUrl !== targetUrl) {
      authWindow.webContents
        .loadURL(targetUrl, { userAgent: FIREFOX_AUTH_UA })
        .catch((err) => {
          log.warn("Failed to reload Google auth window", targetUrl, err);
        });
    }
    return;
  }

  if (!isSignedInState && sessionController) {
    await sessionController.clearGoogleAuthCookies();
  }

  const partition = getYouTubePartition();
  const win = new BrowserWindow({
    width: 520,
    height: 700,
    parent: mainWindow ?? undefined,
    title: "登录 Google 账号",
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

  const unregister = sessionController?.registerAuthWebContents(
    win.webContents.id,
  );
  win.webContents.once("destroyed", () => unregister?.());
  win.webContents.setUserAgent(FIREFOX_AUTH_UA);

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
        loadUrlInYouTubeView(url);
        if (!win.isDestroyed()) {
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

  try {
    await win.loadURL(targetUrl, { userAgent: FIREFOX_AUTH_UA });
  } catch (err) {
    log.warn("Failed to load Google sign-in window", targetUrl, err);
  }
}

function loadUrlInYouTubeView(url: string): void {
  if (!youtubeView) return;
  currentLoadError = null;
  layoutYouTubeView();
  youtubeView.webContents.loadURL(url).catch((err) => {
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
    await sessionController.signOutAndClear(loadUrlInYouTubeView);
  }
}

function focusYouTubeView(): void {
  if (!mainWindow || mainWindow.isDestroyed() || !youtubeView) return;
  if (currentLoadError !== null) return;
  if (authWindow && !authWindow.isDestroyed() && authWindow.isFocused()) return;
  youtubeView.webContents.focus();
}

function pauseYouTubePlayback(): void {
  if (!youtubeView) return;
  const wc = youtubeView.webContents;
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

async function togglePictureInPicture(): Promise<void> {
  if (!youtubeView || currentLoadError !== null) return;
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
    await youtubeView.webContents.executeJavaScript(pipScript, true);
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
  const detailParts: string[] = [];
  if (info.notes) {
    detailParts.push(info.notes);
  }
  detailParts.push(
    "下载新版 DMG 覆盖安装到 Applications 后，已登录的 Google 账号和设置会自动保留。",
  );

  const { response } = await dialog.showMessageBox(mainWindow, {
    type: "info",
    title: "发现新版本",
    message: `发现新版本 v${info.version}（当前版本 v${app.getVersion()}）`,
    detail: detailParts.join("\n\n"),
    buttons: ["下载 DMG", "查看更新日志", "忽略此版本", "稍后提醒"],
    defaultId: 0,
    cancelId: 3,
  });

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
      await showUpdateDialog(result.info);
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
      youtubeView?.webContents.reload();
    },
    forceReload: () => {
      currentLoadError = null;
      layoutYouTubeView();
      youtubeView?.webContents.reloadIgnoringCache();
    },
    goBack: () => {
      if (youtubeView?.webContents.navigationHistory.canGoBack()) {
        youtubeView.webContents.navigationHistory.goBack();
      }
    },
    goForward: () => {
      if (youtubeView?.webContents.navigationHistory.canGoForward()) {
        youtubeView.webContents.navigationHistory.goForward();
      }
    },
    goHome: () => loadUrlInYouTubeView(YOUTUBE_HOME_URL),
    copyCurrentUrl: () => {
      const current = youtubeView?.webContents.getURL();
      if (current) clipboard.writeText(current);
    },
    openInBrowser: () => {
      const current = youtubeView?.webContents.getURL();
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
      if (!youtubeView) return;
      if (youtubeView.webContents.isDevToolsOpened()) {
        youtubeView.webContents.closeDevTools();
      } else {
        youtubeView.webContents.openDevTools({ mode: "detach" });
      }
    },
    getAlwaysOnTop: () => mainWindow?.isAlwaysOnTop() ?? false,
  });

  Menu.setApplicationMenu(menu);
}

async function createMainWindow(): Promise<void> {
  persistedConfig = loadConfig();
  const bounds = getSafeWindowBounds(persistedConfig.windowBounds);
  const partition = getYouTubePartition();

  sessionController = configureYouTubeSession((signedIn) => {
    isSignedInState = signedIn;
    broadcastState();
  });
  isSignedInState = await checkIsSignedIn(sessionController.ytSession);

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 900,
    minHeight: 600,
    title: "YouTube Desktop",
    backgroundColor: "#0f0f0f",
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

  youtubeView = new WebContentsView({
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

  youtubeView.setBackgroundColor("#0f0f0f");
  mainWindow.contentView.addChildView(youtubeView);
  layoutYouTubeView();

  const ytWC = youtubeView.webContents;
  ytWC.setZoomFactor(persistedConfig.zoomFactor);

  attachNavigationPolicy(ytWC, partition, {
    navigatePrimary: loadUrlInYouTubeView,
  });
  attachContextMenu(ytWC, openSafeExternal);

  const persistCurrentUrl = (url: string) => {
    if (shouldPersistUrl(url)) {
      persistedConfig = { ...persistedConfig, lastUrl: url };
      saveConfig(persistedConfig);
    }
  };

  ytWC.on("did-start-loading", () => {
    isLoadingState = true;
    broadcastState();
  });

  ytWC.on("did-stop-loading", () => {
    isLoadingState = false;
    broadcastState();
  });

  ytWC.on("did-navigate", (_event, url) => {
    currentLoadError = null;
    layoutYouTubeView();
    persistCurrentUrl(url);
    broadcastState();
  });

  ytWC.on("did-navigate-in-page", (_event, url) => {
    persistCurrentUrl(url);
    broadcastState();
  });

  ytWC.on("page-title-updated", () => {
    broadcastState();
  });

  ytWC.on(
    "did-fail-load",
    (_event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      currentLoadError = { code: errorCode, description: errorDescription };
      isLoadingState = false;
      layoutYouTubeView();
      broadcastState();
    },
  );

  ytWC.on("enter-html-full-screen", () => {
    isHtmlFullscreen = true;
    layoutYouTubeView();
  });

  ytWC.on("leave-html-full-screen", () => {
    isHtmlFullscreen = false;
    layoutYouTubeView();
  });

  ytWC.on("did-finish-load", () => {
    if (mainWindow?.isFocused()) {
      focusYouTubeView();
    }
  });

  mainWindow.on("resize", layoutYouTubeView);
  mainWindow.on("enter-full-screen", layoutYouTubeView);
  mainWindow.on("leave-full-screen", layoutYouTubeView);
  mainWindow.on("focus", () => {
    setImmediate(focusYouTubeView);
  });
  mainWindow.on("show", () => {
    if (youtubeView && !youtubeView.webContents.isDestroyed()) {
      youtubeView.webContents.setAudioMuted(false);
    }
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
      if (youtubeView && !youtubeView.webContents.isDestroyed()) {
        youtubeView.webContents.setAudioMuted(true);
      }
      pauseYouTubePlayback();
      if (mainWindow?.isFullScreen()) {
        mainWindow.once("leave-full-screen", () => mainWindow?.hide());
        mainWindow.setFullScreen(false);
      } else {
        mainWindow?.hide();
      }
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
    youtubeView = null;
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
}

function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.STATE_GET, () => buildState());

  ipcMain.on(IPC_CHANNELS.NAV_BACK, () => {
    if (youtubeView?.webContents.navigationHistory.canGoBack()) {
      youtubeView.webContents.navigationHistory.goBack();
    }
    focusYouTubeView();
  });

  ipcMain.on(IPC_CHANNELS.NAV_FORWARD, () => {
    if (youtubeView?.webContents.navigationHistory.canGoForward()) {
      youtubeView.webContents.navigationHistory.goForward();
    }
    focusYouTubeView();
  });

  ipcMain.on(IPC_CHANNELS.NAV_RELOAD, () => {
    currentLoadError = null;
    layoutYouTubeView();
    youtubeView?.webContents.reload();
    focusYouTubeView();
  });

  ipcMain.on(IPC_CHANNELS.NAV_HOME, () => {
    loadUrlInYouTubeView(YOUTUBE_HOME_URL);
    focusYouTubeView();
  });

  ipcMain.on(IPC_CHANNELS.NAV_SIGN_IN, () => {
    if (isSignedInState) {
      showSignedInAccountMenu();
      return;
    }
    void openGoogleSignInWindow(GOOGLE_SIGNIN_URL);
  });

  ipcMain.on(IPC_CHANNELS.NAV_COPY_URL, () => {
    const current = youtubeView?.webContents.getURL();
    if (current) clipboard.writeText(current);
    focusYouTubeView();
  });

  ipcMain.on(IPC_CHANNELS.NAV_OPEN_EXTERNAL, () => {
    const current = youtubeView?.webContents.getURL();
    if (current) openSafeExternal(current);
  });

  ipcMain.on(IPC_CHANNELS.WINDOW_TOGGLE_ALWAYS_ON_TOP, () => {
    if (!mainWindow) return;
    const next = !mainWindow.isAlwaysOnTop();
    mainWindow.setAlwaysOnTop(next);
    persistedConfig = { ...persistedConfig, alwaysOnTop: next };
    saveConfig(persistedConfig);
    refreshMenu();
    broadcastState();
    focusYouTubeView();
  });

  ipcMain.on(IPC_CHANNELS.PLAYER_TOGGLE_PIP, () => {
    void togglePictureInPicture().finally(() => {
      focusYouTubeView();
    });
  });

  ipcMain.on(IPC_CHANNELS.UPDATE_OPEN_DIALOG, () => {
    if (availableUpdate) {
      void showUpdateDialog(availableUpdate);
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
      loadUrlInYouTubeView(getTargetUrl(maybeUrl));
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
    if (youtubeView) {
      loadUrlInYouTubeView(target);
      mainWindow?.show();
      mainWindow?.focus();
    } else {
      pendingDeepLinkUrl = target;
    }
  });

  app.whenReady().then(async () => {
    app.setAsDefaultProtocolClient("youtubedesktop");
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
    if (youtubeView && !youtubeView.webContents.isDestroyed()) {
      youtubeView.webContents.setAudioMuted(true);
    }
    pauseYouTubePlayback();
    if (startupUpdateTimer) {
      clearTimeout(startupUpdateTimer);
      startupUpdateTimer = null;
    }
    persistBounds();
    if (sessionController && !didFlushBeforeQuit) {
      event.preventDefault();
      didFlushBeforeQuit = true;
      const controller = sessionController;
      controller
        .flush()
        .finally(() => {
          controller.dispose();
          app.quit();
        });
    }
  });
}
