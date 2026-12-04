# Install Local AI extension into Cursor / VS Code (Windows).
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Src = Join-Path $Root "ide-extension"
$Ui = Join-Path $Src "webview-ui"

if (Test-Path (Join-Path $Ui "package.json")) {
  Write-Host "Building webview-ui..."
  Push-Location $Ui
  if (Test-Path package-lock.json) { npm ci } else { npm install }
  npm run build
  Pop-Location
}

$Dests = @(
  (Join-Path $env:USERPROFILE ".cursor\extensions\local.qwen-llm-toggle-1.0.0"),
  (Join-Path $env:USERPROFILE ".vscode\extensions\local.qwen-llm-toggle-1.0.0")
)

$Files = @(
  "extension.js", "package.json", "permissions.js", "ide-context.js",
  "agent-provider.js", "tools.js", "llm-runtime.js", "platform.js"
)

foreach ($Dest in $Dests) {
  if (-not (Test-Path $Dest)) { continue }
  foreach ($f in $Files) {
    Copy-Item (Join-Path $Src $f) (Join-Path $Dest $f) -Force
  }
  if (Test-Path "$Root\model-config.js") {
    Copy-Item "$Root\model-config.js" (Join-Path $Dest "model-config.js") -Force
  }
  if (Test-Path (Join-Path $Src "media")) {
    Copy-Item (Join-Path $Src "media") (Join-Path $Dest "media") -Recurse -Force
  }
  Remove-Item (Join-Path $Dest "webview-ui") -Recurse -Force -ErrorAction SilentlyContinue
  Copy-Item (Join-Path $Ui "dist") (Join-Path $Dest "webview-ui") -Recurse -Force
  Write-Host "Updated $Dest"
}
Write-Host "Done. Reload Window, then open Local AI."