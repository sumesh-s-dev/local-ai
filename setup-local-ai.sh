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

Local AI setup complete
  LLM root:  $ROOT
  Models:    $ROOT/models/
  Config:    $ROOT/local-ai-models.json

Next:
  1. Reload Window in Cursor/VS Code
  2. Open Local AI → Settings (gear)
  3. Turn server on · pick/download a model · Use model & restart

Optional: LLM_ROOT=$ROOT bash $ROOT/setup-local-ai.sh
EOF