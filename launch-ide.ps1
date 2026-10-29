# HyperAgent IDE PowerShell Launcher
$ErrorActionPreference = "Stop"

$rootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$vslExe = Join-Path $rootDir "vscodium\VSCodium.exe"
$dataDir = Join-Path $rootDir "hyperagent-data\user-data"
$extDir = Join-Path $rootDir "hyperagent-data\extensions"
$coreExt = Join-Path $rootDir "hyperagent-data\extensions\hyperagent-core"

$lockFile = Join-Path $dataDir "code.lock"
if (Test-Path $lockFile) {
    Remove-Item $lockFile -Force -ErrorAction SilentlyContinue
}

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host " Launching HyperAgent IDE (Code-OSS Electron Dev Version)" -ForegroundColor Green
Write-Host " Integrated: Void UI + Cline ReAct + Goose MCP + Zed UX" -ForegroundColor Yellow
Write-Host "========================================================" -ForegroundColor Cyan

Start-Process -FilePath $vslExe -WindowStyle Normal -ArgumentList @(
    "--user-data-dir `"$dataDir`"",
    "--extensions-dir `"$extDir`"",
    "--extensionDevelopmentPath=`"$coreExt`"",
    "`"$rootDir`""
)
