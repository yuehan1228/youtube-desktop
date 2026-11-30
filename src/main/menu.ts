import {
  app,
  clipboard,
  Menu,
  type MenuItemConstructorOptions,
  type WebContents,
} from "electron";
import { isSafeExternalUrl } from "./domains";

export interface AppMenuActions {
  checkForUpdates: () => void;
  signIn: () => void;
  signOut: () => void;
  reload: () => void;
  forceReload: () => void;
  goBack: () => void;
  goForward: () => void;
  goHome: () => void;
  copyCurrentUrl: () => void;
  openInBrowser: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  zoomReset: () => void;
  toggleAlwaysOnTop: () => void;
  togglePip: () => void;
  toggleDevTools: () => void;
  getAlwaysOnTop: () => boolean;
}

export function buildApplicationMenu(actions: AppMenuActions): Menu {
  const isMac = process.platform === "darwin";

  const appSubmenu: MenuItemConstructorOptions[] = [
    { role: "about", label: "关于 YouTube Desktop" },
    {
      label: "检查更新...",
      click: actions.checkForUpdates,
    },
    { type: "separator" },
    {
      label: "登录 / 切换 Google 账号...",
      click: actions.signIn,
    },
    {
      label: "退出登录并清除会话",
      click: actions.signOut,
    },
    { type: "separator" },
  ];

  if (isMac) {
    appSubmenu.push(
      { role: "services", label: "服务" },
      { type: "separator" },
      { role: "hide", label: "隐藏 YouTube Desktop" },
      { role: "hideOthers", label: "隐藏其他" },
      { role: "unhide", label: "全部显示" },
      { type: "separator" },
    );
  }

  appSubmenu.push({
    role: "quit",
    label: "退出 YouTube Desktop",
    accelerator: "CmdOrCtrl+Q",
  });

  const template: MenuItemConstructorOptions[] = [
    {
      label: isMac ? app.name : "应用",
      submenu: appSubmenu,
    },
    {
      label: "编辑",
      submenu: [
        { role: "undo", label: "撤销" },
        { role: "redo", label: "重做" },
        { type: "separator" },
        { role: "cut", label: "剪切" },
        { role: "copy", label: "复制" },
        { role: "paste", label: "粘贴" },
        { role: "delete", label: "删除" },
        { role: "selectAll", label: "全选" },
      ],
    },
    {
      label: "视图",
      submenu: [
        {
          label: "重新加载",
          accelerator: "CmdOrCtrl+R",
          click: actions.reload,
        },
        {
          label: "强制重新加载",
          accelerator: "Shift+CmdOrCtrl+R",
          click: actions.forceReload,
        },
        { type: "separator" },
        {
          label: "实际大小",
          accelerator: "CmdOrCtrl+0",
          click: actions.zoomReset,
        },
        {
          label: "放大",
          accelerator: "CmdOrCtrl+=",
          click: actions.zoomIn,
        },
        {
          label: "缩小",
          accelerator: "CmdOrCtrl+-",
          click: actions.zoomOut,
        },
        { type: "separator" },
        { role: "togglefullscreen", label: "切换全屏" },
        {
          label: "开发者工具",
          accelerator: isMac ? "Alt+Cmd+I" : "Ctrl+Shift+I",
          click: actions.toggleDevTools,
        },
      ],
    },
    {
      label: "历史与导航",
      submenu: [
        {
          label: "后退",
          accelerator: "CmdOrCtrl+[",
          click: actions.goBack,
        },
        {
          label: "前进",
          accelerator: "CmdOrCtrl+]",
          click: actions.goForward,
        },
        {
          label: "首页",
          accelerator: "Shift+CmdOrCtrl+H",
          click: actions.goHome,
        },
        { type: "separator" },
        {
          label: "复制当前链接",
          accelerator: "Shift+CmdOrCtrl+C",
          click: actions.copyCurrentUrl,
        },
        {
          label: "在默认浏览器中打开",
          accelerator: "Shift+CmdOrCtrl+O",
          click: actions.openInBrowser,
        },
      ],
    },
    {
      label: "播放",
      submenu: [
        {
          label: "画中画 (Picture-in-Picture)",
          accelerator: "Shift+CmdOrCtrl+P",
          click: actions.togglePip,
        },
        {
          label: "窗口置顶",
          type: "checkbox",
          checked: actions.getAlwaysOnTop(),
          accelerator: "Shift+CmdOrCtrl+T",
          click: actions.toggleAlwaysOnTop,
        },
      ],
    },
    {
      label: "窗口",
      submenu: [
        { role: "minimize", label: "最小化" },
        ...(isMac
          ? ([
              { role: "zoom", label: "缩放" },
              { type: "separator" },
              { role: "front", label: "前置全部窗口" },
              { type: "separator" },
              { role: "close", label: "关闭窗口" },
            ] as MenuItemConstructorOptions[])
          : ([{ role: "close", label: "关闭窗口" }] as MenuItemConstructorOptions[])),
      ],
    },
  ];

  return Menu.buildFromTemplate(template);
}

export interface ContextMenuNavigationOptions {
  canGoBack?: () => boolean;
  goBack?: () => void;
  canGoForward?: () => boolean;
  goForward?: () => void;
}

export function attachContextMenu(
  webContents: WebContents,
  openExternal: (url: string) => void,
  navOptions?: ContextMenuNavigationOptions,
): void {
  webContents.on("context-menu", (_event, params) => {
    const items: MenuItemConstructorOptions[] = [];

    if (params.misspelledWord && params.dictionarySuggestions.length > 0) {
      for (const suggestion of params.dictionarySuggestions) {
        items.push({
          label: suggestion,
          click: () => webContents.replaceMisspelling(suggestion),
        });
      }
      items.push({ type: "separator" });
    }

    if (params.isEditable) {
      items.push(
        { role: "cut", label: "剪切" },
        { role: "copy", label: "复制" },
        { role: "paste", label: "粘贴" },
        { role: "selectAll", label: "全选" },
      );
    } else if (params.selectionText.trim().length > 0) {
      items.push({ role: "copy", label: "复制" });
    }

    if (params.linkURL && isSafeExternalUrl(params.linkURL)) {
      if (items.length > 0) items.push({ type: "separator" });
      items.push(
        {
          label: "在默认浏览器中打开链接",
          click: () => openExternal(params.linkURL),
        },
        {
          label: "复制链接地址",
          click: () => clipboard.writeText(params.linkURL),
        },
      );
    }

    if (params.mediaType === "image" && isSafeExternalUrl(params.srcURL)) {
      if (items.length > 0) items.push({ type: "separator" });
      items.push({
        label: "复制图片链接",
        click: () => clipboard.writeText(params.srcURL),
      });
    }

    if (items.length > 0) items.push({ type: "separator" });

    const canBack = navOptions?.canGoBack
      ? navOptions.canGoBack()
      : webContents.navigationHistory.canGoBack();
    const canForward = navOptions?.canGoForward
      ? navOptions.canGoForward()
      : webContents.navigationHistory.canGoForward();

    items.push(
      {
        label: "后退",
        enabled: canBack,
        click: () => {
          if (navOptions?.goBack) {
            navOptions.goBack();
          } else {
            webContents.navigationHistory.goBack();
          }
        },
      },
      {
        label: "前进",
        enabled: canForward,
        click: () => {
          if (navOptions?.goForward) {
            navOptions.goForward();
          } else {
            webContents.navigationHistory.goForward();
          }
        },
      },
      {
        label: "重新加载",
        click: () => webContents.reload(),
      },
    );

    if (!app.isPackaged) {
      items.push(
        { type: "separator" },
        {
          label: "检查元素",
          click: () => webContents.inspectElement(params.x, params.y),
        },
      );
    }

    Menu.buildFromTemplate(items).popup({
      x: params.x,
      y: params.y,
    });
  });
}
