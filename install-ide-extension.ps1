# Install Local AI extension into Cursor / VS Code (Windows).
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Src = Join-Path $Root "ide-extension"
$Ui = Join-Path $Src "webview-ui"

Write-Host "Building Local AI (TypeScript)..."
Push-Location $Root
if (Test-Path package-lock.json) { npm ci } else { npm install }
npm run build
Pop-Location

$Dests = @(
  (Join-Path $env:USERPROFILE ".cursor\extensions\local.qwen-llm-toggle-1.0.0"),
  (Join-Path $env:USERPROFILE ".vscode\extensions\local.qwen-llm-toggle-1.0.0")
)

$Stale = @(
  "extension.js", "agent-provider.js", "ide-context.js", "llm-runtime.js",
  "permissions.js", "platform.js", "tools.js", "chat-provider.js", "webview.html"
)

foreach ($Dest in $Dests) {
  if (-not (Test-Path $Dest)) { continue }
  Copy-Item (Join-Path $Src "package.json") (Join-Path $Dest "package.json") -Force
  Remove-Item (Join-Path $Dest "out") -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item (Join-Path $Dest "webview-ui") -Recurse -Force -ErrorAction SilentlyContinue
  foreach ($f in $Stale) {
    Remove-Item (Join-Path $Dest $f) -Force -ErrorAction SilentlyContinue
  }
  Copy-Item (Join-Path $Src "out") (Join-Path $Dest "out") -Recurse -Force
  if (Test-Path (Join-Path $Src "media")) {
    Copy-Item (Join-Path $Src "media") (Join-Path $Dest "media") -Recurse -Force
  }
  Copy-Item (Join-Path $Ui "dist") (Join-Path $Dest "webview-ui") -Recurse -Force
  Write-Host "Updated $Dest"
}
Write-Host "Done. Reload Window, then open Local AI."