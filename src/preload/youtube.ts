import { ipcRenderer } from "electron";
import { IPC_CHANNELS } from "~shared/types";
import { shouldOpenVideoInLayer } from "../main/domains";

const isPrimaryYouTubeHost =
  window.location.hostname === "www.youtube.com" ||
  window.location.hostname === "youtube.com";

const INTERACTIVE_CONTROL_SELECTOR = [
  "button",
  "input",
  "textarea",
  "select",
  "yt-button-shape",
  "tp-yt-paper-button",
  "ytd-menu-renderer",
  "ytd-thumbnail-overlay-toggle-button-renderer",
  "ytd-toggle-button-renderer",
  "ytd-button-renderer",
].join(", ");

if (isPrimaryYouTubeHost) {
  document.addEventListener(
    "click",
    (event) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      let anchor: HTMLAnchorElement | null = null;
      for (const node of event.composedPath()) {
        if (!(node instanceof Element)) continue;
        if (node.matches(INTERACTIVE_CONTROL_SELECTOR)) {
          return;
        }
        if (node instanceof HTMLAnchorElement && node.href) {
          anchor = node;
          break;
        }
      }

      if (!anchor) return;
      if (shouldOpenVideoInLayer(window.location.href, anchor.href)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        ipcRenderer.send(IPC_CHANNELS.VIDEO_OPEN_LAYER, anchor.href);
      }
    },
    true,
  );

  document.addEventListener(
    "mouseup",
    (event) => {
      if (event.button === 3) {
        event.preventDefault();
        ipcRenderer.send(IPC_CHANNELS.NAV_BACK);
      } else if (event.button === 4) {
        event.preventDefault();
        ipcRenderer.send(IPC_CHANNELS.NAV_FORWARD);
      }
    },
    true,
  );
}
