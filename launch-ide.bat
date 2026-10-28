@echo off
setlocal
title HyperAgent IDE 2.0 (eGovFrame 4.x Studio)

set ROOT_DIR=%~dp0
if "%ROOT_DIR:~-1%"=="\" set ROOT_DIR=%ROOT_DIR:~0,-1%
set VSL_EXE=%ROOT_DIR%\vscodium\VSCodium.exe
set DATA_DIR=%ROOT_DIR%\hyperagent-data\user-data
set EXT_DIR=%ROOT_DIR%\hyperagent-data\extensions

echo ========================================================
echo  Starting HyperAgent IDE 2.0 (eGovFrame 4.x AI Studio)
echo ========================================================

start "" "%VSL_EXE%" --new-window --user-data-dir "%DATA_DIR%" --extensions-dir "%EXT_DIR%" "%ROOT_DIR%" %*

endlocal
