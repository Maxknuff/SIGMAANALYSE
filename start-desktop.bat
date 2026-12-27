@echo off
title SIGMA-ANALYSE Starter
cd /d "%~dp0"
if exist "release\win-unpacked\SIGMA-ANALYSE.exe" (
  start "" "release\win-unpacked\SIGMA-ANALYSE.exe"
  exit /b 0
)
echo Starte SIGMA-ANALYSE aus dem Projektordner...
if not exist "node_modules" call npm.cmd install
call npm.cmd run start
