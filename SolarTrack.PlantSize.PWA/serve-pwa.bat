@echo off
echo Starting Plant Size Mobile PWA on http://0.0.0.0:8085 ...
echo Open this PC's local IP (e.g. http://192.168.x.x:8085) on your mobile browser once, then tap "Install App" / "Add to Home Screen".
echo After installing, it works 100%% offline without internet or login.
npx --yes serve -l 8085 "%~dp0"
