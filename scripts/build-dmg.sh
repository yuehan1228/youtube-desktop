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

sync
MAX_ATTEMPTS=5
for attempt in $(seq 1 "$MAX_ATTEMPTS"); do
  rm -f "$DMG_PATH"
  if hdiutil create \
    -volname "YouTube Desktop" \
    -srcfolder "$STAGING_DIR" \
    -ov \
    -format UDZO \
    "$DMG_PATH"; then
    break
  fi
  if [[ "$attempt" -eq "$MAX_ATTEMPTS" ]]; then
    echo "hdiutil create failed after ${MAX_ATTEMPTS} attempts" >&2
    exit 1
  fi
  echo "hdiutil create failed (attempt ${attempt}/${MAX_ATTEMPTS}), retrying in 3s..." >&2
  sleep 3
done

echo "DMG created at: $DMG_PATH"
