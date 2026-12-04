# Install Local AI extension into Cursor / VS Code (Windows).
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Src = Join-Path $Root "ide-extension"
$Ui = Join-Path $Src "webview-ui"
$Pkg = Get-Content (Join-Path $Src "package.json") | ConvertFrom-Json
$ExtFolder = "$($Pkg.publisher).$($Pkg.name)-$($Pkg.version)"
$LegacyFolder = "local.qwen-llm-toggle-1.0.0"

Write-Host "Building Local AI (TypeScript)..."
Push-Location $Root
if (Test-Path package-lock.json) { npm ci } else { npm install }
npm run build
Pop-Location

function Install-To($Dest) {
  New-Item -ItemType Directory -Force -Path $Dest | Out-Null
  Copy-Item (Join-Path $Src "package.json") (Join-Path $Dest "package.json") -Force
  Remove-Item (Join-Path $Dest "out") -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item (Join-Path $Dest "webview-ui") -Recurse -Force -ErrorAction SilentlyContinue
  Copy-Item (Join-Path $Src "out") (Join-Path $Dest "out") -Recurse -Force
  if (Test-Path (Join-Path $Src "media")) {
    Copy-Item (Join-Path $Src "media") (Join-Path $Dest "media") -Recurse -Force
  }
  Copy-Item (Join-Path $Ui "dist") (Join-Path $Dest "webview-ui") -Recurse -Force
  Write-Host "Updated $Dest ($($Pkg.publisher))"
}

$Bases = @(
  (Join-Path $env:USERPROFILE ".cursor\extensions"),
  (Join-Path $env:USERPROFILE ".vscode\extensions")
)

foreach ($Base in $Bases) {
  if (-not (Test-Path $Base)) { continue }
  Install-To (Join-Path $Base $ExtFolder)
  $Legacy = Join-Path $Base $LegacyFolder
  if ((Test-Path $Legacy) -and ($LegacyFolder -ne $ExtFolder)) {
    Install-To $Legacy
  }
}

Write-Host "Done. Reload Window, then open Local AI."