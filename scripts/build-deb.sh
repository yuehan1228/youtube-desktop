#!/usr/bin/env bash
set -euo pipefail
umask 022

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

pnpm package

ARCH="$(uname -m)"
case "$ARCH" in
  x86_64)
    FORGE_ARCH="x64"
    DEB_ARCH="amd64"
    ;;
  aarch64|arm64)
    FORGE_ARCH="arm64"
    DEB_ARCH="arm64"
    ;;
  *)
    echo "Unsupported Linux architecture: $ARCH" >&2
    exit 1
    ;;
esac

VERSION="$(node -p "require('./package.json').version")"
APP_DIR="$ROOT_DIR/out/YouTube Desktop-linux-${FORGE_ARCH}"
EXEC_PATH="$APP_DIR/youtube-desktop"
DEB_PATH="$ROOT_DIR/out/YouTube-Desktop-${VERSION}-${DEB_ARCH}.deb"
STAGING_DIR="$(mktemp -d)"

cleanup() {
  rm -rf "$STAGING_DIR"
}
trap cleanup EXIT

if [[ ! -d "$APP_DIR" || ! -x "$EXEC_PATH" ]]; then
  echo "Packaged Linux app not found at: $APP_DIR" >&2
  exit 1
fi

mkdir -p \
  "$STAGING_DIR/DEBIAN" \
  "$STAGING_DIR/usr/lib/youtube-desktop" \
  "$STAGING_DIR/usr/bin" \
  "$STAGING_DIR/usr/share/applications" \
  "$STAGING_DIR/usr/share/pixmaps" \
  "$STAGING_DIR/usr/share/doc/youtube-desktop"

cp -a "$APP_DIR/." "$STAGING_DIR/usr/lib/youtube-desktop/"

ln -s ../lib/youtube-desktop/youtube-desktop "$STAGING_DIR/usr/bin/youtube-desktop"

DESKTOP_FILE="$STAGING_DIR/usr/share/applications/youtube-desktop.desktop"
cat > "$DESKTOP_FILE" <<'EOF'
[Desktop Entry]
Name=YouTube Desktop
GenericName=YouTube Client
Comment=Unofficial YouTube Desktop app with Google Account login and native desktop integration
Exec=/usr/bin/youtube-desktop %U
Icon=youtube-desktop
Terminal=false
Type=Application
StartupNotify=true
StartupWMClass=youtube-desktop
Categories=AudioVideo;Video;
MimeType=x-scheme-handler/youtubedesktop;
EOF

if command -v desktop-file-validate >/dev/null 2>&1; then
  desktop-file-validate "$DESKTOP_FILE"
fi

if python3 -c "import PIL" >/dev/null 2>&1; then
  python3 - "$ROOT_DIR/assets/icon.png" "$STAGING_DIR" <<'PY'
import os
import sys
from PIL import Image

src_path, staging_dir = sys.argv[1], sys.argv[2]
with Image.open(src_path) as im:
    rgba = im.convert("RGBA")
    for size in (48, 64, 128, 256, 512):
        out_dir = os.path.join(
            staging_dir, "usr", "share", "icons", "hicolor", f"{size}x{size}", "apps"
        )
        os.makedirs(out_dir, exist_ok=True)
        resample = getattr(Image, "Resampling", Image).LANCZOS
        resized = rgba.resize((size, size), resample)
        resized.save(os.path.join(out_dir, "youtube-desktop.png"), "PNG")
        if size == 512:
            pix_path = os.path.join(
                staging_dir, "usr", "share", "pixmaps", "youtube-desktop.png"
            )
            resized.save(pix_path, "PNG")
PY
else
  mkdir -p "$STAGING_DIR/usr/share/icons/hicolor/1024x1024/apps"
  cp "$ROOT_DIR/assets/icon.png" "$STAGING_DIR/usr/share/icons/hicolor/1024x1024/apps/youtube-desktop.png"
  cp "$ROOT_DIR/assets/icon.png" "$STAGING_DIR/usr/share/pixmaps/youtube-desktop.png"
fi

if [[ -f "$ROOT_DIR/assets/icon.svg" ]]; then
  mkdir -p "$STAGING_DIR/usr/share/icons/hicolor/scalable/apps"
  cp "$ROOT_DIR/assets/icon.svg" "$STAGING_DIR/usr/share/icons/hicolor/scalable/apps/youtube-desktop.svg"
fi

if [[ -f "$ROOT_DIR/LICENSE" ]]; then
  cp "$ROOT_DIR/LICENSE" "$STAGING_DIR/usr/share/doc/youtube-desktop/copyright"
fi

INSTALLED_SIZE="$(du -sk "$STAGING_DIR/usr" | awk '{print $1}')"

cat > "$STAGING_DIR/DEBIAN/control" <<EOF
Package: youtube-desktop
Version: ${VERSION}
Section: video
Priority: optional
Architecture: ${DEB_ARCH}
Installed-Size: ${INSTALLED_SIZE}
Maintainer: yuehan1228 <yuehan1228@users.noreply.github.com>
Homepage: https://github.com/yuehan1228/youtube-desktop
Depends: libgtk-3-0 | libgtk-3-0t64, libnotify4, libnss3, libxss1, libxtst6, xdg-utils, libatspi2.0-0 | libatspi2.0-0t64, libuuid1, libsecret-1-0, libasound2 | libasound2t64, libgbm1
Description: Unofficial YouTube Desktop client
 Unofficial YouTube Desktop app with Google Account login, persistent
 session management, and native desktop integration.
EOF

cat > "$STAGING_DIR/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e

if [ -d /usr/lib/youtube-desktop ]; then
  chmod 0755 /usr/lib/youtube-desktop || true
fi

if [ -f /usr/lib/youtube-desktop/chrome-sandbox ]; then
  chown root:root /usr/lib/youtube-desktop/chrome-sandbox || true
  chmod 4755 /usr/lib/youtube-desktop/chrome-sandbox || true
fi

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications || true
fi

if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t /usr/share/icons/hicolor || true
fi

exit 0
EOF

cat > "$STAGING_DIR/DEBIAN/postrm" <<'EOF'
#!/bin/sh
set -e

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications || true
fi

if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t /usr/share/icons/hicolor || true
fi

exit 0
EOF

chmod 0755 "$STAGING_DIR"
find "$STAGING_DIR" -type d -exec chmod 0755 {} +
find "$STAGING_DIR/usr" -type f -exec chmod go-w,a+r {} +
chmod 0644 "$STAGING_DIR/DEBIAN/control"
chmod 0755 "$STAGING_DIR/DEBIAN/postinst" "$STAGING_DIR/DEBIAN/postrm"
if [[ -f "$STAGING_DIR/usr/lib/youtube-desktop/chrome-sandbox" ]]; then
  chmod 4755 "$STAGING_DIR/usr/lib/youtube-desktop/chrome-sandbox"
fi

rm -f "$DEB_PATH"
dpkg-deb --root-owner-group --build "$STAGING_DIR" "$DEB_PATH"

ls -lh "$DEB_PATH"
echo "DEB created at: $DEB_PATH"
