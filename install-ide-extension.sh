#!/usr/bin/env bash
# Build extension + install into all detected VS Code–compatible IDE extension folders.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
SRC="$ROOT/ide-extension"
UI="$SRC/webview-ui"
SCRIPT="$ROOT/scripts/extension-targets.mjs"

echo "Building Local AI — sumesh-s-dev/local-ai…"
(cd "$ROOT" && (npm ci 2>/dev/null || npm install) && npm run build)

PUB=$(node -p "require('$SRC/package.json').publisher")
NAME=$(node -p "require('$SRC/package.json').name")
VER=$(node -p "require('$SRC/package.json').version")
AUTHOR=$(node -p "require('$SRC/package.json').author.name || require('$SRC/package.json').publisher")
EXT_FOLDER="${PUB}.${NAME}-${VER}"
LEGACY_FOLDER="local.qwen-llm-toggle-1.0.0"

install_to() {
  local DEST="$1"
  mkdir -p "$DEST"
  cp -a "$SRC/package.json" "$DEST/"
  for f in README.md CHANGELOG.md; do
    [[ -f "$SRC/$f" ]] && cp -a "$SRC/$f" "$DEST/"
  done
  if [[ -d "$ROOT/docs/screenshots" ]]; then
    mkdir -p "$DEST/media/screenshots"
    cp -a "$ROOT/docs/screenshots/"*.png "$DEST/media/screenshots/"
  fi
  rm -rf "$DEST/out" "$DEST/webview-ui" "$DEST/webview"
  rm -f "$DEST/webview.html" "$DEST/chat-provider.js"
  rm -f "$DEST/"{extension,agent-provider,ide-context,llm-runtime,permissions,platform,tools}.js
  cp -a "$SRC/out" "$DEST/out"
  [[ -d "$SRC/media" ]] && cp -a "$SRC/media" "$DEST/"
  cp -a "$UI/dist" "$DEST/webview-ui"
  echo "  → $DEST"
}

echo "Installing ${EXT_FOLDER} (publisher: ${PUB}, ${AUTHOR})…"
mapfile -t BASES < <(node "$SCRIPT")
COUNT=0
for BASE in "${BASES[@]}"; do
  [[ -n "$BASE" ]] || continue
  install_to "$BASE/$EXT_FOLDER"
  COUNT=$((COUNT + 1))
  if [[ -d "$BASE/$LEGACY_FOLDER" && "$LEGACY_FOLDER" != "$EXT_FOLDER" ]]; then
    install_to "$BASE/$LEGACY_FOLDER"
    COUNT=$((COUNT + 1))
  fi
done

echo ""
echo "Installed to ${COUNT} path(s). Reload Window in Cursor / VS Code / VSCodium / Windsurf."
echo "Open sidebar: activity bar → Local AI. Docs: docs/INSTALL.md"
echo "Disable duplicate extension if you still have publisher “local”."