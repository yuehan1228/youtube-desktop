[简体中文](./README.md) | English

# YouTube Desktop (macOS)

An unofficial macOS YouTube Desktop client built with Electron, TypeScript, and Vite. It delivers the full YouTube web experience with dedicated Google Account login compatibility, persistent sessions on macOS, and native desktop integration.

## Features

- **Full YouTube Web Parity**: Home feed, Subscriptions, Shorts, Playlists, Comments, Captions, Live Chat, YouTube Studio, and account preferences all work natively.
- **Google Account Sign-In & Session Persistence**:
  - Uses a dedicated macOS Firefox-profile sign-in window sharing the same persistent partition (`persist:youtube` / `persist:youtube-dev`), stripping `Sec-CH-UA*` Client Hints and stale rejection cookies to avoid Google's "This browser or app may not be secure" block;
  - Keeps the primary YouTube view on a cleaned standard Chrome User-Agent with matching `Sec-CH-UA` headers, while allowing `accounts.google.*`, `myaccount.google.*`, `consent.google.*`, `gds.google.com`, `ogs.google.com`, `accounts.youtube.com`, and 2FA popups;
  - Disables the `EnableCookieEncryption` fuse on macOS so unsigned local/open-source builds retain cookies across restarts without Keychain ACL mismatches, paired with debounced cookie flushing and pre-quit storage flush.
- **Native macOS Integration**:
  - `hiddenInset` titlebar aligned with macOS traffic lights, light/dark theme adaptation, draggable topbar, and automatic topbar hiding in fullscreen;
  - Native macOS menu bar, context menu, Picture-in-Picture (PiP), Always-on-Top, persisted page zoom, pauses playback and hides to Dock on window close (`Cmd+W`), multi-monitor safe bounds restoration, and `youtubedesktop://` deep link support.
  - Preserves browse pages (creator channels, Home, Subscriptions, Search) and their exact scroll position in a layered view stack when opening videos, returning without reloading.
- **Release Update Checker**: Automatically checks GitHub Releases on startup (or manually via **Check for Updates...** in the app menu) and notifies with release notes and a one-click DMG download prompt when a newer version is available.

## Download & Installation

Download `YouTube-Desktop-1.0.3-arm64.dmg` from the [Releases page](https://github.com/yuehan1228/youtube-desktop/releases):

1. Open the `.dmg` disk image and drag `YouTube Desktop.app` into `Applications`.
2. Because this open-source build is not notarized with a paid Apple Developer ID certificate, if macOS reports that the app is damaged or cannot be verified on first launch, run:
   ```bash
   xattr -cr "/Applications/YouTube Desktop.app"
   ```

## Development & Build

```bash
pnpm install
pnpm start
```

### Scripts

- `pnpm typecheck` — Run TypeScript type checking
- `pnpm test` — Run unit tests for domain allowlists, UA cleaning, and header helpers
- `pnpm generate:icon` — Generate `assets/icon.png` and `assets/icon.icns`
- `pnpm package` — Package `out/YouTube Desktop-darwin-arm64/YouTube Desktop.app`
- `pnpm make` — Build `.zip` distributable archive
- `pnpm build:dmg` — Package the app and create a macOS `.dmg` installer

## Keyboard Shortcuts

| Action | Shortcut |
| --- | --- |
| Back / Forward | `⌘ [` / `⌘ ]` |
| Reload / Force Reload | `⌘ R` / `⇧ ⌘ R` |
| Home | `⇧ ⌘ H` |
| Copy Current URL | `⇧ ⌘ C` |
| Open in Default Browser | `⇧ ⌘ O` |
| Picture-in-Picture (PiP) | `⇧ ⌘ P` |
| Always on Top | `⇧ ⌘ T` |
| Zoom In / Out / Reset | `⌘ +` / `⌘ -` / `⌘ 0` |
| Toggle Full Screen | `⌃ ⌘ F` |

## License

[MIT](./LICENSE)
