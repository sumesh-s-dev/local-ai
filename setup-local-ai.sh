#!/usr/bin/env bash
# One-shot Local AI setup: paths, defaults, extension build, optional server enable.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONF_DIR="$HOME/.config/local-ai"

mkdir -p "$CONF_DIR" "$ROOT/models"
echo "$ROOT" > "$CONF_DIR/llm-root"
export LLM_ROOT="$ROOT"

if [[ -f "$ROOT/package.json" ]]; then
  echo "Building TypeScript (model-config, server-control, extension)…"
  (cd "$ROOT" && (npm ci 2>/dev/null || npm install) && npm run build:root)
fi

node "$ROOT/model-config.js" json >/dev/null
node -e "
const fs=require('fs');
const p=require('path');
const root=process.env.LLM_ROOT;
for (const f of ['chat-settings.json','local-ai-permissions.json','chat-sessions.json']) {
  const full=p.join(root,f);
  if (!fs.existsSync(full)) {
    if (f==='chat-sessions.json') fs.writeFileSync(full,'{\"chats\":[],\"activeId\":null,\"sessions\":{}}');
    else if (f==='chat-settings.json') fs.writeFileSync(full, JSON.stringify({
      permissionsGranted:true, allowRead:true, allowWrite:true, allowRun:true,
      temperature:0.6, topP:0.95, maxTokens:2048, effort:'medium', think:true, systemPrompt:''
    }, null, 2));
  }
}
"

if [[ -x "$ROOT/install-ide-extension.sh" ]]; then
  bash "$ROOT/install-ide-extension.sh"
fi

if systemctl --user list-unit-files qwen-llm.service &>/dev/null; then
  systemctl --user enable qwen-llm.service 2>/dev/null || true
  echo "Tip: systemctl --user start qwen-llm.service"
fi

cat <<EOF

Local AI — setup complete (S Sumesh / sumesh-s-dev)
  Repo:      $ROOT
  Models:    $ROOT/models/
  Config:    $ROOT/local-ai-models.json
  Full guide: $ROOT/docs/INSTALL.md

Next:
  1. Reload Window (Cursor, VS Code, VSCodium, Windsurf, …)
  2. Activity bar → Local AI
  3. Settings → server ON → choose model → start

Server: node $ROOT/server-control.js on
EOF