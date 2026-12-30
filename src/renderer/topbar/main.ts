import type { AppTopbarState } from "~shared/types";
import type { YTDesktopBridge } from "../../preload/topbar";

declare global {
  interface Window {
    ytDesktop: YTDesktopBridge;
  }
}

const btnBack = document.getElementById("btn-back") as HTMLButtonElement;
const btnForward = document.getElementById("btn-forward") as HTMLButtonElement;
const btnReload = document.getElementById("btn-reload") as HTMLButtonElement;
const btnHome = document.getElementById("btn-home") as HTMLButtonElement;
const btnPip = document.getElementById("btn-pip") as HTMLButtonElement;
const btnPin = document.getElementById("btn-pin") as HTMLButtonElement;
const btnCopy = document.getElementById("btn-copy") as HTMLButtonElement;
const btnExternal = document.getElementById("btn-external") as HTMLButtonElement;
const btnUpdate = document.getElementById("btn-update") as HTMLButtonElement;
const updateLabel = document.getElementById("update-label") as HTMLSpanElement;
const btnAccount = document.getElementById("btn-account") as HTMLButtonElement;
const accountLabel = document.getElementById("account-label") as HTMLSpanElement;
const authBadge = document.getElementById("auth-badge") as HTMLSpanElement;
const pageTitle = document.getElementById("page-title") as HTMLSpanElement;
const loadingBar = document.getElementById("loading-bar") as HTMLDivElement;
const errorOverlay = document.getElementById("error-overlay") as HTMLElement;
const errorDetail = document.getElementById(
  "error-detail",
) as HTMLParagraphElement;
const btnRetry = document.getElementById("btn-retry") as HTMLButtonElement;
const btnErrorHome = document.getElementById(
  "btn-error-home",
) as HTMLButtonElement;

let copyFeedbackTimer: number | null = null;
let appliedPlatformTooltips: NodeJS.Platform | null = null;

function applyPlatformTooltips(platform: NodeJS.Platform): void {
  if (appliedPlatformTooltips === platform) return;
  appliedPlatformTooltips = platform;
  const isMac = platform === "darwin";

  btnBack.title = isMac ? "后退 (⌘[)" : "后退 (Ctrl+[)";
  btnForward.title = isMac ? "前进 (⌘])" : "前进 (Ctrl+])";
  btnReload.title = isMac ? "刷新 (⌘R)" : "刷新 (Ctrl+R)";
  btnHome.title = isMac ? "YouTube 首页 (⇧⌘H)" : "YouTube 首页 (Ctrl+Shift+H)";
  btnPip.title = isMac ? "画中画 (⇧⌘P)" : "画中画 (Ctrl+Shift+P)";
  btnPin.title = isMac ? "窗口置顶 (⇧⌘T)" : "窗口置顶 (Ctrl+Shift+T)";
  btnCopy.title = isMac ? "复制当前链接 (⇧⌘C)" : "复制当前链接 (Ctrl+Shift+C)";
  btnExternal.title = isMac
    ? "在浏览器中打开 (⇧⌘O)"
    : "在浏览器中打开 (Ctrl+Shift+O)";
}

function renderState(state: AppTopbarState): void {
  document.body.classList.toggle("platform-darwin", state.platform === "darwin");
  applyPlatformTooltips(state.platform);

  btnBack.disabled = !state.canGoBack;
  btnForward.disabled = !state.canGoForward;
  btnPin.classList.toggle("active", state.alwaysOnTop);

  pageTitle.textContent = state.title || "YouTube";
  authBadge.classList.toggle("hidden", !state.isAuthPage);
  loadingBar.classList.toggle("hidden", !state.isLoading);

  btnAccount.classList.toggle("signed-in", state.isSignedIn);
  accountLabel.textContent = state.isSignedIn ? "已登录" : "登录 Google";
  btnAccount.title = state.isSignedIn
    ? "账号菜单（切换账号 / 退出登录）"
    : "登录 Google 账号";

  if (state.availableUpdate) {
    updateLabel.textContent = `↑ v${state.availableUpdate.version}`;
    btnUpdate.title = `发现新版本 v${state.availableUpdate.version}，点击查看详情`;
    btnUpdate.classList.remove("hidden");
  } else {
    btnUpdate.classList.add("hidden");
  }

  if (state.loadError) {
    errorDetail.textContent = `错误码 ${state.loadError.code}: ${state.loadError.description}`;
    errorOverlay.classList.remove("hidden");
  } else {
    errorOverlay.classList.add("hidden");
  }
}

for (const button of document.querySelectorAll<HTMLButtonElement>(
  "#topbar button, #error-overlay button",
)) {
  button.addEventListener("mousedown", (event) => {
    event.preventDefault();
  });
  button.addEventListener("click", () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });
}

btnBack.addEventListener("click", () => window.ytDesktop.back());
btnForward.addEventListener("click", () => window.ytDesktop.forward());
btnReload.addEventListener("click", () => window.ytDesktop.reload());
btnHome.addEventListener("click", () => window.ytDesktop.home());
btnPip.addEventListener("click", () => window.ytDesktop.togglePip());
btnPin.addEventListener("click", () => window.ytDesktop.toggleAlwaysOnTop());
btnExternal.addEventListener("click", () => window.ytDesktop.openExternal());
btnUpdate.addEventListener("click", () => window.ytDesktop.openUpdateDialog());
btnAccount.addEventListener("click", () => window.ytDesktop.signIn());
btnRetry.addEventListener("click", () => window.ytDesktop.reload());
btnErrorHome.addEventListener("click", () => window.ytDesktop.home());

btnCopy.addEventListener("click", () => {
  window.ytDesktop.copyUrl();
  btnCopy.classList.add("active");
  if (copyFeedbackTimer !== null) {
    window.clearTimeout(copyFeedbackTimer);
  }
  copyFeedbackTimer = window.setTimeout(() => {
    btnCopy.classList.remove("active");
    copyFeedbackTimer = null;
  }, 900);
});

document.body.classList.toggle(
  "platform-darwin",
  window.ytDesktop.platform === "darwin",
);
applyPlatformTooltips(window.ytDesktop.platform);

window.ytDesktop.onStateUpdate(renderState);
window.ytDesktop.getState().then(renderState).catch(() => {});
