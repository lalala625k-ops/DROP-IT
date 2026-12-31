#!/usr/bin/env sh
set -eu

TARGET="${1:-all}"
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
EXTENSIONS_DIR="$(dirname -- "$SCRIPT_DIR")"
VERSION="$(sed -n 's/^[[:space:]]*"version":[[:space:]]*"\([^"]*\)".*/\1/p' "$SCRIPT_DIR/manifest.json" | head -n 1)"

SHARED_FILES="
background.js
ext-api.js
processor.js
source-reader.js
core.js
source-rules.js
drag-source.js
image-data.js
clipboard.js
popup.html
popup.css
popup.js
README.md
icons/16.png
icons/32.png
icons/48.png
icons/128.png
icons/icon.svg
"

stage_files() {
  BROWSER="$1"
  DEST="$2"
  rm -rf "$DEST"
  mkdir -p "$DEST/icons"
  if [ "$BROWSER" = "firefox" ]; then
    cp "$SCRIPT_DIR/manifest.firefox.json" "$DEST/manifest.json"
  else
    cp "$SCRIPT_DIR/manifest.json" "$DEST/manifest.json"
    cp "$SCRIPT_DIR/offscreen.html" "$DEST/offscreen.html"
    cp "$SCRIPT_DIR/offscreen.js" "$DEST/offscreen.js"
  fi
  for file in $SHARED_FILES; do
    cp "$SCRIPT_DIR/$file" "$DEST/$file"
  done
}

build_chromium() {
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "$TMP_DIR"' EXIT
  stage_files chromium "$TMP_DIR/edge-image-source"
  OUT="$EXTENSIONS_DIR/edge-image-source-$VERSION.zip"
  rm -f "$OUT"
  (cd "$TMP_DIR" && zip -qr "$OUT" edge-image-source)
  rm -rf "$TMP_DIR"
  trap - EXIT
  printf '%s\n' "$OUT"
}

build_firefox() {
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "$TMP_DIR"' EXIT
  stage_files firefox "$TMP_DIR"
  OUT="$EXTENSIONS_DIR/firefox-image-source-$VERSION.xpi"
  rm -f "$OUT"
  (cd "$TMP_DIR" && zip -qr "$OUT" .)
  rm -rf "$TMP_DIR"
  trap - EXIT
  printf '%s\n' "$OUT"
}

case "$TARGET" in
  all)
    build_chromium
    build_firefox
    ;;
  chromium)
    build_chromium
    ;;
  firefox)
    build_firefox
    ;;
  *)
    printf 'Usage: %s [all|chromium|firefox]\n' "$0" >&2
    exit 1
    ;;
esac
