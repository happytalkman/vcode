@echo off
rem HyperAgent Studio (Electron) launcher.  Usage: Launch-HyperAgent-Desktop.bat [workspace folder]
setlocal
cd /d "%~dp0hyperagent-desktop"
if not exist node_modules\monaco-editor (
    echo Installing editor dependency...
    call npm install --no-audit --no-fund || exit /b 1
)
node launch.cjs %*
endlocal
