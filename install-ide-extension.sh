#!/usr/bin/env bash
# Build TypeScript extension + webview, sync into installed editor extensions.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
SRC="$ROOT/ide-extension"
UI="$SRC/webview-ui"

echo "Building Local AI (TypeScript)…"
(cd "$ROOT" && (npm ci 2>/dev/null || npm install) && npm run build)

PUB=$(node -p "require('$SRC/package.json').publisher")
NAME=$(node -p "require('$SRC/package.json').name")
VER=$(node -p "require('$SRC/package.json').version")
EXT_FOLDER="${PUB}.${NAME}-${VER}"
LEGACY_FOLDER="local.qwen-llm-toggle-1.0.0"

install_to() {
  local DEST="$1"
  mkdir -p "$DEST"
  cp -a "$SRC/package.json" "$DEST/"
  rm -rf "$DEST/out" "$DEST/webview-ui" "$DEST/webview"
  rm -f "$DEST/webview.html" "$DEST/chat-provider.js"
  rm -f "$DEST/"{extension,agent-provider,ide-context,llm-runtime,permissions,platform,tools}.js
  cp -a "$SRC/out" "$DEST/out"
  [[ -d "$SRC/media" ]] && cp -a "$SRC/media" "$DEST/"
  cp -a "$UI/dist" "$DEST/webview-ui"
  echo "Updated $DEST (${PUB})"
}

for BASE in \
  "$HOME/.cursor/extensions" \
  "$HOME/.vscode/extensions" \
  "$HOME/.antigravity-ide/extensions"
do
  [[ -d "$BASE" ]] || continue
  install_to "$BASE/$EXT_FOLDER"
  if [[ -d "$BASE/$LEGACY_FOLDER" && "$LEGACY_FOLDER" != "$EXT_FOLDER" ]]; then
  install_to "$BASE/$LEGACY_FOLDER"
  fi
done

echo "Done. Publisher: ${PUB}. Reload Window → Local AI."
echo "Tip: disable old “local” copy in Extensions if you see two Local AI entries."