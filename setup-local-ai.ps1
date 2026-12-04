# Local AI one-shot setup (Windows).
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Conf = Join-Path $env:LOCALAPPDATA "local-ai"
New-Item -ItemType Directory -Force -Path $Conf, (Join-Path $Root "models") | Out-Null
Set-Content -Path (Join-Path $Conf "llm-root") -Value $Root -NoNewline
$env:LLM_ROOT = $Root

if (Test-Path "$Root\package.json") {
  Write-Host "Building TypeScript..."
  Push-Location $Root
  if (Test-Path package-lock.json) { npm ci } else { npm install }
  npm run build:root
  Pop-Location
}

& node "$Root\model-config.js" json | Out-Null

$setup = @"
const fs=require('fs'); const p=require('path');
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
"@
& node -e $setup

if (Test-Path "$Root\install-ide-extension.ps1") {
  & "$Root\install-ide-extension.ps1"
}

Write-Host @"

Local AI setup complete (S Sumesh / sumesh-s-dev)
  Repo:      $Root
  Models:    $Root\models
  Guide:     $Root\docs\INSTALL.md

Next: Reload Window -> Local AI sidebar -> Settings -> server ON
Server: node server-control.js on
Put llama-server.exe in bin\ and .gguf files in models\
"@