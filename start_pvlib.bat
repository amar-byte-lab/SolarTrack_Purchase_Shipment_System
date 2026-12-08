@echo off
title SolarTrack pvlib-python Sizing Microservice
echo ======================================================
echo Starting SolarTrack pvlib-python FastAPI Service...
echo Listening on http://127.0.0.1:8001
echo ======================================================
cd /d "%~dp0SolarTrack.PvlibService"
.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8001
pause
