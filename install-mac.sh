#!/usr/bin/env bash
set -euo pipefail

# LunarPeak macOS Installer (bypasses browser Gatekeeper quarantine cleanly)
LATEST_TAG="$(curl -fsSL https://api.github.com/repos/iitzlunarttv/lunarpeak/releases/latest 2>/dev/null | sed -n 's/.*"tag_name":[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1 || true)"
VERSION="${LATEST_TAG#v}"
if [[ -z "$VERSION" ]]; then
  VERSION="2.4.0"
fi
ARCH="$(uname -m)"

if [[ "$ARCH" == "arm64" ]]; then
  DMG_NAME="LunarPeak-${VERSION}-arm64.dmg"
  echo "Detected Apple Silicon Mac (arm64)"
else
  DMG_NAME="LunarPeak-${VERSION}.dmg"
  echo "Detected Intel Mac (x86_64)"
fi

DMG_URL="https://github.com/iitzlunarttv/lunarpeak/releases/download/v${VERSION}/${DMG_NAME}"
WORK_DIR="$(mktemp -d)"
MOUNT_DIR="${WORK_DIR}/mnt"
mkdir -p "$MOUNT_DIR"

cleanup() {
  hdiutil detach "$MOUNT_DIR" -quiet 2>/dev/null || true
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

echo "Downloading LunarPeak v${VERSION}..."
curl -fL --progress-bar "$DMG_URL" -o "${WORK_DIR}/${DMG_NAME}"

echo "Mounting installer..."
hdiutil attach "${WORK_DIR}/${DMG_NAME}" -nobrowse -quiet -mountpoint "$MOUNT_DIR"

if [[ -w /Applications ]]; then
  APP_DEST="/Applications/LunarPeak.app"
else
  mkdir -p "$HOME/Applications"
  APP_DEST="$HOME/Applications/LunarPeak.app"
fi

echo "Installing to ${APP_DEST}..."
rm -rf "$APP_DEST"
ditto "${MOUNT_DIR}/LunarPeak.app" "$APP_DEST"

# Ensure no quarantine attributes remain on the bundle
xattr -cr "$APP_DEST" 2>/dev/null || true

echo "Launching LunarPeak..."
open -a "$APP_DEST"
echo "Done! LunarPeak is installed in ${APP_DEST}."
