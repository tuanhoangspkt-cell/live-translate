@echo off
cd /d "%~dp0"
echo Dang khoi dong Gemini 3.5 Live Translate...
start "" http://localhost:5173
.\node_modules\.bin\vite.cmd --port 5173
