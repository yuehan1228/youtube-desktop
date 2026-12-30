import { MakerZIP } from "@electron-forge/maker-zip";
import { VitePlugin } from "@electron-forge/plugin-vite";
import { FusesPlugin } from "@electron-forge/plugin-fuses";
import { FuseV1Options, FuseVersion } from "@electron/fuses";

const config = {
  packagerConfig: {
    name: "YouTube Desktop",
    executableName: "youtube-desktop",
    appBundleId: "app.youtubedesktop.macos",
    appCategoryType: "public.app-category.video",
    icon: "assets/icon",
    extraResource: ["assets/icon.png"],
    asar: true,
    extendInfo: {
      NSMicrophoneUsageDescription:
        "YouTube Desktop 需要访问麦克风以支持 YouTube 语音搜索或直播音频功能。",
      NSCameraUsageDescription:
        "YouTube Desktop 需要访问摄像头以支持 YouTube 直播或视频录制功能。",
    },
    protocols: [
      {
        name: "YouTube Desktop",
        schemes: ["youtubedesktop"],
      },
    ],
  },
  rebuildConfig: {},
  makers: [new MakerZIP({}, ["darwin"])],
  plugins: [
    new VitePlugin({
      build: [
        {
          entry: "src/main/index.ts",
          config: "config/vite/main.ts",
          target: "main",
        },
        {
          entry: "src/preload/topbar.ts",
          config: "config/vite/preload-topbar.ts",
          target: "preload",
        },
        {
          entry: "src/preload/youtube.ts",
          config: "config/vite/preload-youtube.ts",
          target: "preload",
        },
      ],
      renderer: [
        {
          name: "topbar",
          config: "config/vite/renderer.ts",
        },
      ],
    }),
    new FusesPlugin({
      version: FuseVersion.V1,
      strictlyRequireAllFuses: true,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: process.platform !== "darwin",
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
      [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
      [FuseV1Options.WasmTrapHandlers]: true,
      [FuseV1Options.LoadBrowserProcessSpecificV8Snapshot]: false,
    }),
  ],
};

export default config;
