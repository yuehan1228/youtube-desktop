import { ipcRenderer } from "electron";
import { IPC_CHANNELS } from "~shared/types";

const isYouTubeOrigin =
  window.location.hostname === "youtube.com" ||
  window.location.hostname.endsWith(".youtube.com");

function pickActiveVideo(): HTMLVideoElement | null {
  const videos = Array.from(document.querySelectorAll("video"));
  if (videos.length === 0) return null;
  const playing = videos.find((v) => !v.paused && v.readyState > 0);
  if (playing) return playing;
  const withSrc = videos.find((v) => v.readyState > 0 || v.currentSrc);
  return withSrc ?? videos[0];
}

if (isYouTubeOrigin) {
  ipcRenderer.on(IPC_CHANNELS.YOUTUBE_TOGGLE_PIP, async () => {
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return;
      }
      const video = pickActiveVideo();
      if (video && typeof video.requestPictureInPicture === "function") {
        if (video.disablePictureInPicture) {
          video.disablePictureInPicture = false;
        }
        await video.requestPictureInPicture();
      }
    } catch {
      // Browser may reject PiP when no video metadata is loaded yet.
    }
  });
}
