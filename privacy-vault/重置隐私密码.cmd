@echo off
chcp 65001 >nul
title Reset privacy workspace password
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0reset-vault.ps1" %*
echo.
pause
