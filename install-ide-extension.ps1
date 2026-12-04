# Install Local AI into all detected VS Code-compatible extension folders (Windows).
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Src = Join-Path $Root "ide-extension"
$Ui = Join-Path $Src "webview-ui"
$Pkg = Get-Content (Join-Path $Src "package.json") | ConvertFrom-Json
$ExtFolder = "$($Pkg.publisher).$($Pkg.name)-$($Pkg.version)"
$LegacyFolder = "local.qwen-llm-toggle-1.0.0"
$Author = if ($Pkg.author.name) { $Pkg.author.name } else { $Pkg.publisher }

Write-Host "Building Local AI - sumesh-s-dev/local-ai..."
Push-Location $Root
if (Test-Path package-lock.json) { npm ci } else { npm install }
npm run build
Pop-Location

function Install-To($Dest) {
  New-Item -ItemType Directory -Force -Path $Dest | Out-Null
  Copy-Item (Join-Path $Src "package.json") (Join-Path $Dest "package.json") -Force
  foreach ($f in @("README.md", "CHANGELOG.md")) {
    $p = Join-Path $Src $f
    if (Test-Path $p) { Copy-Item $p (Join-Path $Dest $f) -Force }
  }
  $Shots = Join-Path $Root "docs\screenshots"
  if (Test-Path $Shots) {
    $ShotDest = Join-Path $Dest "media\screenshots"
    New-Item -ItemType Directory -Force -Path $ShotDest | Out-Null
    Copy-Item (Join-Path $Shots "*.png") $ShotDest -Force
  }
  Remove-Item (Join-Path $Dest "out") -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item (Join-Path $Dest "webview-ui") -Recurse -Force -ErrorAction SilentlyContinue
  Copy-Item (Join-Path $Src "out") (Join-Path $Dest "out") -Recurse -Force
  if (Test-Path (Join-Path $Src "media")) {
    Copy-Item (Join-Path $Src "media") (Join-Path $Dest "media") -Recurse -Force
  }
  Copy-Item (Join-Path $Ui "dist") (Join-Path $Dest "webview-ui") -Recurse -Force
  Write-Host "  -> $Dest"
}

$Targets = @(
  (Join-Path $env:APPDATA "Cursor\User\extensions"),
  (Join-Path $env:APPDATA "Code\User\extensions"),
  (Join-Path $env:APPDATA "VSCodium\User\extensions"),
  (Join-Path $env:APPDATA "Windsurf\User\extensions"),
  (Join-Path $env:USERPROFILE ".cursor\extensions"),
  (Join-Path $env:USERPROFILE ".vscode\extensions")
) | Select-Object -Unique

foreach ($Base in $Targets) {
  if (-not (Test-Path $Base)) {
    if ($Base -match '\\Cursor\\' -or $Base -match '\\Code\\') {
      New-Item -ItemType Directory -Force -Path $Base | Out-Null
    } else { continue }
  }
  Install-To (Join-Path $Base $ExtFolder)
  $Legacy = Join-Path $Base $LegacyFolder
  if ((Test-Path $Legacy) -and ($LegacyFolder -ne $ExtFolder)) {
    Install-To $Legacy
  }
}

Write-Host ""
Write-Host "Installed (publisher: $($Pkg.publisher), $Author). Reload Window -> Local AI sidebar."
Write-Host "See docs/INSTALL.md"