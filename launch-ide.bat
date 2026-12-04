@echo off
setlocal enabledelayedexpansion
title HyperAgent IDE 2.0 (eGovFrame 4.x & Palantir Ontology Studio)

set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"
set "DATA_DIR=%ROOT_DIR%\hyperagent-data\user-data"
set "EXT_DIR=%ROOT_DIR%\hyperagent-data\extensions"
set "CORE_EXT=%ROOT_DIR%\hyperagent-data\extensions\hyperagent-core"

if exist "%DATA_DIR%\code.lock" del /f /q "%DATA_DIR%\code.lock"

echo ========================================================
echo  Starting HyperAgent IDE 2.0 (Smart Multi-Host Launcher)
echo ========================================================

set "IDE_EXE="
if exist "%ROOT_DIR%\vscodium\VSCodium.exe" set "IDE_EXE=%ROOT_DIR%\vscodium\VSCodium.exe"
if not defined IDE_EXE if exist "%LOCALAPPDATA%\Programs\VSCodium\VSCodium.exe" set "IDE_EXE=%LOCALAPPDATA%\Programs\VSCodium\VSCodium.exe"
if not defined IDE_EXE if exist "%ProgramFiles%\VSCodium\VSCodium.exe" set "IDE_EXE=%ProgramFiles%\VSCodium\VSCodium.exe"
if not defined IDE_EXE if exist "%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe" set "IDE_EXE=%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe"
if not defined IDE_EXE if exist "%ProgramFiles%\Microsoft VS Code\Code.exe" set "IDE_EXE=%ProgramFiles%\Microsoft VS Code\Code.exe"

if defined IDE_EXE (
    echo [OK] Launching Desktop IDE Host: "!IDE_EXE!"
    start "" "!IDE_EXE!" --new-window --user-data-dir "%DATA_DIR%" --extensions-dir "%EXT_DIR%" --extensionDevelopmentPath="%CORE_EXT%" "%ROOT_DIR%" %*
    goto :eof
)

where code >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    echo [OK] Launching via system 'code' CLI...
    call code --new-window --extensionDevelopmentPath="%CORE_EXT%" "%ROOT_DIR%" %*
    goto :eof
)

echo [INFO] Desktop VSCodium/VSCode not found. Starting Live Web Studio ^& Ontology Server on Port 8080...
node "%ROOT_DIR%\bin\hyperagent-cli.js" --serve 8080
endlocal
