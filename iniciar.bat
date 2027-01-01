@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Falta Node.js. Descargalo en https://nodejs.org & pause & exit /b 1)
node server.js
pause
