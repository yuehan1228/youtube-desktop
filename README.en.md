[简体中文](./README.md) | English

# YouTube Desktop (macOS / Ubuntu)

An unofficial YouTube Desktop client for macOS and Ubuntu/Linux built with Electron, TypeScript, and Vite. It delivers the full YouTube web experience with dedicated Google Account login compatibility, persistent sessions, and native desktop integration.

## Features

- **Full YouTube Web Parity**: Home feed, Subscriptions, Shorts, Playlists, Comments, Captions, Live Chat, YouTube Studio, and account preferences all work natively.
- **Google Account Sign-In & Session Persistence**:
  - Uses a dedicated macOS Firefox-profile sign-in window sharing the same persistent partition (`persist:youtube` / `persist:youtube-dev`), stripping `Sec-CH-UA*` Client Hints and stale rejection cookies to avoid Google's "This browser or app may not be secure" block;
  - Keeps the primary YouTube view on a cleaned standard Chrome User-Agent with matching `Sec-CH-UA` headers, while allowing `accounts.google.*`, `myaccount.google.*`, `consent.google.*`, `gds.google.com`, `ogs.google.com`, `accounts.youtube.com`, and 2FA popups;
  - Disables the `EnableCookieEncryption` fuse on macOS so unsigned local/open-source builds retain cookies across restarts without Keychain ACL mismatches, paired with debounced cookie flushing and pre-quit storage flush.
- **Native Desktop Integration**:
  - **macOS**: `hiddenInset` titlebar aligned with traffic lights, draggable topbar, fullscreen topbar auto-hide, pause-and-hide to Dock on close (`Cmd+W`), and quick restore from Dock;
  - **Ubuntu / Linux**: Native window icon and `.desktop` launcher entry, auto-hidden menu bar (press `Alt` to reveal), and `youtubedesktop://` protocol registration;
  - Shared: Light/dark theme adaptation, native menus, context menu, Picture-in-Picture (PiP), Always-on-Top, persisted page zoom, multi-monitor safe bounds restoration, and layered view stack preserving browse scroll position.
- **Release Update Checker**: Automatically checks GitHub Releases on startup (or manually via **Check for Updates...** in the app menu) and notifies with release notes and a one-click DMG download prompt when a newer version is available.

## Download & Installation

### macOS

Download `YouTube-Desktop-1.0.3-arm64.dmg` from the [Releases page](https://github.com/yuehan1228/youtube-desktop/releases):

1. Open the `.dmg` disk image and drag `YouTube Desktop.app` into `Applications`.
2. Because this open-source build is not notarized with a paid Apple Developer ID certificate, if macOS reports that the app is damaged or cannot be verified on first launch, run:
   ```bash
   xattr -cr "/Applications/YouTube Desktop.app"
   ```

### Ubuntu / Debian (.deb)

Download or build `YouTube-Desktop-1.0.3-amd64.deb`, then install with:

```bash
sudo apt install ./out/YouTube-Desktop-1.0.3-amd64.deb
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
- `pnpm package` — Package the app into the platform output folder
- `pnpm make` — Build `.zip` distributable archive
- `pnpm build:dmg` — Package the app and create a macOS `.dmg` installer
- `pnpm build:deb` — Package the app and create a Linux `.deb` installer

## Keyboard Shortcuts

| Action | macOS | Ubuntu / Linux |
| --- | --- | --- |
| Back / Forward | `⌘ [` / `⌘ ]` | `Ctrl [` / `Ctrl ]` |
| Reload / Force Reload | `⌘ R` / `⇧ ⌘ R` | `Ctrl R` / `Ctrl Shift R` |
| Home | `⇧ ⌘ H` | `Ctrl Shift H` |
| Copy Current URL | `⇧ ⌘ C` | `Ctrl Shift C` |
| Open in Default Browser | `⇧ ⌘ O` | `Ctrl Shift O` |
| Picture-in-Picture (PiP) | `⇧ ⌘ P` | `Ctrl Shift P` |
| Always on Top | `⇧ ⌘ T` | `Ctrl Shift T` |
| Zoom In / Out / Reset | `⌘ +` / `⌘ -` / `⌘ 0` | `Ctrl +` / `Ctrl -` / `Ctrl 0` |
| Toggle Full Screen | `⌃ ⌘ F` | `F11` |

## License

[MIT](./LICENSE)
