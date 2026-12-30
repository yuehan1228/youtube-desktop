import { contextBridge, ipcRenderer } from "electron";
import { IPC_CHANNELS, type AppTopbarState } from "~shared/types";

export interface YTDesktopBridge {
  platform: NodeJS.Platform;
  back: () => void;
  forward: () => void;
  reload: () => void;
  home: () => void;
  signIn: () => void;
  copyUrl: () => void;
  openExternal: () => void;
  toggleAlwaysOnTop: () => void;
  togglePip: () => void;
  openUpdateDialog: () => void;
  getState: () => Promise<AppTopbarState>;
  onStateUpdate: (callback: (state: AppTopbarState) => void) => () => void;
}

const api: YTDesktopBridge = {
  platform: process.platform,
  back: () => ipcRenderer.send(IPC_CHANNELS.NAV_BACK),
  forward: () => ipcRenderer.send(IPC_CHANNELS.NAV_FORWARD),
  reload: () => ipcRenderer.send(IPC_CHANNELS.NAV_RELOAD),
  home: () => ipcRenderer.send(IPC_CHANNELS.NAV_HOME),
  signIn: () => ipcRenderer.send(IPC_CHANNELS.NAV_SIGN_IN),
  copyUrl: () => ipcRenderer.send(IPC_CHANNELS.NAV_COPY_URL),
  openExternal: () => ipcRenderer.send(IPC_CHANNELS.NAV_OPEN_EXTERNAL),
  toggleAlwaysOnTop: () =>
    ipcRenderer.send(IPC_CHANNELS.WINDOW_TOGGLE_ALWAYS_ON_TOP),
  togglePip: () => ipcRenderer.send(IPC_CHANNELS.PLAYER_TOGGLE_PIP),
  openUpdateDialog: () => ipcRenderer.send(IPC_CHANNELS.UPDATE_OPEN_DIALOG),
  getState: () => ipcRenderer.invoke(IPC_CHANNELS.STATE_GET),
  onStateUpdate: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      state: AppTopbarState,
    ) => {
      callback(state);
    };
    ipcRenderer.on(IPC_CHANNELS.STATE_UPDATED, listener);
    return () => ipcRenderer.off(IPC_CHANNELS.STATE_UPDATED, listener);
  },
};

contextBridge.exposeInMainWorld("ytDesktop", api);
