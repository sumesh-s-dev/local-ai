#!/usr/bin/env bash
# Build TypeScript extension + webview, sync into installed editor extensions.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
SRC="$ROOT/ide-extension"
UI="$SRC/webview-ui"

echo "Building Local AI (TypeScript)…"
(cd "$ROOT" && (npm ci 2>/dev/null || npm install) && npm run build)

for DEST in \
  "$HOME/.cursor/extensions/local.qwen-llm-toggle-1.0.0" \
  "$HOME/.vscode/extensions/local.qwen-llm-toggle-1.0.0" \
  "$HOME/.antigravity-ide/extensions/local.qwen-llm-toggle-1.0.0"
do
  if [[ -d "$DEST" ]]; then
    cp -a "$SRC/package.json" "$DEST/"
    rm -rf "$DEST/out" "$DEST/webview-ui" "$DEST/webview"
    rm -f "$DEST/webview.html" "$DEST/chat-provider.js"
    rm -f "$DEST/"{extension,agent-provider,ide-context,llm-runtime,permissions,platform,tools}.js
    cp -a "$SRC/out" "$DEST/out"
    [[ -d "$SRC/media" ]] && cp -a "$SRC/media" "$DEST/"
    cp -a "$UI/dist" "$DEST/webview-ui"
    echo "Updated $DEST"
  fi
done
echo "Done. Reload Window → Local AI → Chat."