#!/usr/bin/env bash
# Sync Local AI IDE extension (Vite React + Tailwind webview).
set -euo pipefail
SRC="$(cd "$(dirname "$0")/ide-extension" && pwd)"
UI="$SRC/webview-ui"

if [[ -f "$UI/package.json" ]]; then
  echo "Building webview-ui (React + Tailwind)…"
  (cd "$UI" && (npm ci 2>/dev/null || npm install) && npm run build)
fi

for DEST in \
  "$HOME/.cursor/extensions/local.qwen-llm-toggle-1.0.0" \
  "$HOME/.vscode/extensions/local.qwen-llm-toggle-1.0.0" \
  "$HOME/.antigravity-ide/extensions/local.qwen-llm-toggle-1.0.0"
do
  if [[ -d "$DEST" ]]; then
    cp -a "$SRC/extension.js" "$SRC/package.json" "$SRC/permissions.js" "$SRC/ide-context.js" "$SRC/agent-provider.js" "$SRC/platform.js" "$DEST/"
    ROOT="$(cd "$(dirname "$0")" && pwd)"
    [[ -f "$ROOT/model-config.js" ]] && cp -a "$ROOT/model-config.js" "$DEST/"
    if [[ -f "$SRC/tools.js" ]]; then cp -a "$SRC/tools.js" "$DEST/"; fi
    if [[ -f "$SRC/llm-runtime.js" ]]; then cp -a "$SRC/llm-runtime.js" "$DEST/"; fi
    if [[ -d "$SRC/media" ]]; then cp -a "$SRC/media" "$DEST/"; fi
    rm -rf "$DEST/webview-ui" "$DEST/webview"
    rm -f "$DEST/webview.html" "$DEST/chat-provider.js"
    cp -a "$UI/dist" "$DEST/webview-ui"
    echo "Updated $DEST (React webview)"
  fi
done
echo "Done. Reload Window → Local AI → Chat."