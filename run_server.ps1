# Start llama-server using model-config.js (Windows).
$ErrorActionPreference = "Stop"
$Dir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Dir

$envJson = & node "$Dir\model-config.js" json 2>$null | ConvertFrom-Json
if (-not $envJson) { throw "model-config.js failed" }

$bin = Join-Path $Dir "bin\llama-server.exe"
if (-not (Test-Path $bin)) { $bin = Join-Path $Dir "bin\llama-server" }
if (-not (Test-Path $bin)) { throw "Put llama-server.exe in bin\" }

$s = $envJson.server
$model = Join-Path $Dir "models" ([System.IO.Path]::GetFileName($envJson.activeMain))
$mm = $envJson.activeMmproj
$mmPath = ""
if ($mm) { $mmPath = Join-Path $Dir "models" ([System.IO.Path]::GetFileName($mm)) }

$args = @(
  "-m", $model,
  "--host", $s.host,
  "--port", "$($s.port)",
  "--device", $s.device,
  "-ngl", "$($s.ngl)",
  "-c", "$($s.ctx)",
  "-b", "$($s.batch)", "-ub", "$($s.ubatch)",
  "-t", "$($s.threads)", "-tb", "$($s.threads)",
  "--jinja"
)
if ($mmPath -and (Test-Path $mmPath)) {
  $args += "--mmproj", $mmPath
}

Write-Host "Starting llama-server on port $($s.port) ..."
& $bin @args