@echo off
setlocal
title HyperAgent IDE - Code-OSS Dev

set ROOT_DIR=%~dp0
if "%ROOT_DIR:~-1%"=="\" set ROOT_DIR=%ROOT_DIR:~0,-1%
set VSL_EXE=%ROOT_DIR%\vscodium\VSCodium.exe
set DATA_DIR=%ROOT_DIR%\hyperagent-data\user-data
set EXT_DIR=%ROOT_DIR%\hyperagent-data\extensions
set CORE_EXT=%ROOT_DIR%\hyperagent-data\extensions\hyperagent-core

echo ========================================================
echo  Starting HyperAgent IDE (Code-OSS Electron Dev Version)
echo  Features: Void UI + Cline Agent + Goose MCP + Zed UX
echo ========================================================

start "" "%VSL_EXE%" --new-window --user-data-dir "%DATA_DIR%" --extensions-dir "%EXT_DIR%" --extensionDevelopmentPath="%CORE_EXT%" "%ROOT_DIR%" %*

endlocal
