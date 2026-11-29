#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

pnpm package

ARCH="$(uname -m)"
if [[ "$ARCH" == "arm64" ]]; then
  FORGE_ARCH="arm64"
else
  FORGE_ARCH="x64"
fi

VERSION="$(node -p "require('./package.json').version")"
APP_DIR="$ROOT_DIR/out/YouTube Desktop-darwin-${FORGE_ARCH}"
APP_PATH="$APP_DIR/YouTube Desktop.app"
DMG_PATH="$ROOT_DIR/out/YouTube-Desktop-${VERSION}-${FORGE_ARCH}.dmg"
STAGING_DIR="$(mktemp -d)"

cleanup() {
  rm -rf "$STAGING_DIR"
}
trap cleanup EXIT

if [[ ! -d "$APP_PATH" ]]; then
  echo "App bundle not found at: $APP_PATH" >&2
  exit 1
fi

cp -R "$APP_PATH" "$STAGING_DIR/"
ln -s /Applications "$STAGING_DIR/Applications"

rm -f "$DMG_PATH"
hdiutil create \
  -volname "YouTube Desktop" \
  -srcfolder "$STAGING_DIR" \
  -ov \
  -format UDZO \
  "$DMG_PATH"

echo "DMG created at: $DMG_PATH"
