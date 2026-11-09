# HyperAgent IDE 2.0 Smart Multi-Host Launcher & Auto-Bootstrapper
param(
    [switch]$BootstrapVSCodium = $false,
    [switch]$HeadlessServer = $false,
    [int]$Port = 8080
)

$ErrorActionPreference = "Stop"
$rootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$dataDir = Join-Path $rootDir "hyperagent-data\user-data"
$extDir = Join-Path $rootDir "hyperagent-data\extensions"
$coreExt = Join-Path $rootDir "hyperagent-data\extensions\hyperagent-core"

# 1. Ensure UTF-8 No-BOM storage.json integrity
$globalStorageDir = Join-Path $dataDir "User\globalStorage"
if (-not (Test-Path $globalStorageDir)) {
    New-Item -ItemType Directory -Path $globalStorageDir -Force | Out-Null
}
$storageJsonPath = Join-Path $globalStorageDir "storage.json"
$uriPath = "file:///" + ($rootDir -replace "\\", "/" -replace ":", "%3A")
$storageObj = @{
    openedPathsList = @{
        workspaces3 = @()
        files2      = @()
    }
    windowsState    = @{
        lastActiveWindow = @{
            folder        = $uriPath
            backupPath    = (Join-Path $dataDir "Backups")
            uiState       = @{ mode = 0; x = 100; y = 80; width = 1440; height = 900 }
        }
    }
} | ConvertTo-Json -Depth 6
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($storageJsonPath, $storageObj, $utf8NoBom)

# Clean stale lock file
$lockFile = Join-Path $dataDir "code.lock"
if (Test-Path $lockFile) {
    Remove-Item $lockFile -Force -ErrorAction SilentlyContinue
}

# 2. Optional Portable VSCodium Auto-Bootstrap
$portableVscodium = Join-Path $rootDir "vscodium\VSCodium.exe"
if ($BootstrapVSCodium -and -not (Test-Path $portableVscodium)) {
    Write-Host "[Bootstrap] Downloading Portable VSCodium Win32-x64..." -ForegroundColor Yellow
    $vscDir = Join-Path $rootDir "vscodium"
    New-Item -ItemType Directory -Path $vscDir -Force | Out-Null
    $zipPath = Join-Path $rootDir "vscodium.zip"
    $releaseUrl = "https://github.com/VSCodium/vscodium/releases/latest/download/VSCodium-win32-x64-1.95.3.24321.zip"
    try {
        Invoke-WebRequest -Uri $releaseUrl -OutFile $zipPath -UseBasicParsing
        Expand-Archive -Path $zipPath -DestinationPath $vscDir -Force
        Remove-Item $zipPath -Force -ErrorAction SilentlyContinue
        Write-Host "[Bootstrap] Portable VSCodium installed at $portableVscodium" -ForegroundColor Green
    } catch {
        Write-Warning "Portable VSCodium download skipped or failed: $($_.Exception.Message)"
    }
}

# 3. Smart IDE Binary Discovery (Portable VSCodium -> System VSCodium -> System VS Code -> Cursor)
function Find-IdeExecutable {
    $candidates = @(
        (Join-Path $rootDir "vscodium\VSCodium.exe"),
        "$env:LOCALAPPDATA\Programs\VSCodium\VSCodium.exe",
        "$env:ProgramFiles\VSCodium\VSCodium.exe",
        "$env:LOCALAPPDATA\Programs\Microsoft VS Code\Code.exe",
        "$env:ProgramFiles\Microsoft VS Code\Code.exe",
        "$env:LOCALAPPDATA\Programs\cursor\Cursor.exe"
    )
    foreach ($cand in $candidates) {
        if ($cand -and (Test-Path $cand)) {
            return $cand
        }
    }
    foreach ($cmdName in @("codium.cmd", "code.cmd", "codium", "code")) {
        $cmdInfo = Get-Command $cmdName -ErrorAction SilentlyContinue
        if ($cmdInfo -and $cmdInfo.Source) {
            return $cmdInfo.Source
        }
    }
    return $null
}

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host " Launching HyperAgent IDE 2.0 (eGovFrame 4.x & Palantir Studio)" -ForegroundColor Green
Write-Host "========================================================" -ForegroundColor Cyan

if (-not $HeadlessServer) {
    $ideExe = Find-IdeExecutable
    if ($ideExe) {
        Write-Host " -> Found IDE Host: $ideExe" -ForegroundColor Yellow
        Start-Process -FilePath $ideExe -WindowStyle Normal -ArgumentList @(
            "--new-window",
            "--user-data-dir `"$dataDir`"",
            "--extensions-dir `"$extDir`"",
            "--extensionDevelopmentPath=`"$coreExt`"",
            "`"$rootDir`""
        )
        exit 0
    } else {
        Write-Warning "No desktop VS Code / VSCodium binary found. Auto-falling back to HyperAgent Live Web Studio & Ontology Server (Port $Port)..."
    }
}

# 4. Fallback: Start Instant Live Web Preview & Ontology Studio Server
$cliScript = Join-Path $rootDir "bin\hyperagent-cli.js"
& node $cliScript --serve $Port
