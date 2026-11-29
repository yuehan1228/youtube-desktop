export const IPC_CHANNELS = {
  NAV_BACK: "nav:back",
  NAV_FORWARD: "nav:forward",
  NAV_RELOAD: "nav:reload",
  NAV_HOME: "nav:home",
  NAV_SIGN_IN: "nav:sign-in",
  NAV_COPY_URL: "nav:copy-url",
  NAV_OPEN_EXTERNAL: "nav:open-external",
  WINDOW_TOGGLE_ALWAYS_ON_TOP: "window:toggle-always-on-top",
  PLAYER_TOGGLE_PIP: "player:toggle-pip",
  STATE_GET: "state:get",
  STATE_UPDATED: "state:updated",
  YOUTUBE_TOGGLE_PIP: "youtube:toggle-pip",
  UPDATE_OPEN_DIALOG: "update:open-dialog",
  VIDEO_OPEN_LAYER: "video:open-layer",
} as const;

export interface UpdateInfo {
  version: string;
  releaseUrl: string;
  downloadUrl: string;
  notes: string;
}

export interface LoadErrorInfo {
  code: number;
  description: string;
}

export interface AppTopbarState {
  title: string;
  url: string;
  canGoBack: boolean;
  canGoForward: boolean;
  isLoading: boolean;
  isSignedIn: boolean;
  isAuthPage: boolean;
  alwaysOnTop: boolean;
  zoomPercent: number;
  loadError: LoadErrorInfo | null;
  availableUpdate: UpdateInfo | null;
  platform: NodeJS.Platform;
}

export interface WindowBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized?: boolean;
}

export interface PersistedConfig {
  windowBounds?: WindowBounds;
  zoomFactor: number;
  lastUrl?: string;
  restoreLastUrl: boolean;
  alwaysOnTop: boolean;
  ignoredUpdateVersion?: string;
}
