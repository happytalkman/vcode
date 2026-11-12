@echo off
setlocal
set "VSCODIUM=%~dp0vscodium\VSCodium.exe"

if not exist "%VSCODIUM%" (
	echo VSCodium was not found at "%VSCODIUM%".
	exit /b 1
)

set "ELECTRON_RUN_AS_NODE=1"
"%VSCODIUM%" "%~dp0bin\hyperagent-preview.js" %*