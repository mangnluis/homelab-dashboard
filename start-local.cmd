@echo off
setlocal
cd /d "%~dp0"
title Homelab - demarrage local

echo.
echo === 1/4 Build et demarrage des conteneurs ===
docker compose up -d --build --remove-orphans
if errorlevel 1 goto :fail

echo.
echo === 2/4 Attente de l'API ===
for /l %%i in (1,1,45) do (
  curl.exe -s -f http://localhost/api/health >nul 2>&1 && goto :up
  timeout /t 2 >nul
)
echo L'API ne repond pas apres 90 s.
docker compose ps
docker compose logs --tail 40 api
goto :fail

:up
echo API OK
docker compose ps

echo.
echo === 3/4 Test de la recherche data.gouv (92100) ===
curl.exe -s "http://localhost/api/leads/search-companies?code_postal=92100" > "%TEMP%\homelab-search.json"
powershell -NoProfile -Command "$r = Get-Content $env:TEMP\homelab-search.json -Raw | ConvertFrom-Json; if ($r.results) { 'OK : ' + $r.total + ' agences actives. Exemple : ' + $r.results[0].name + ' - ' + $r.results[0].address } else { 'ERREUR : ' + ($r | ConvertTo-Json -Compress) }"

echo.
echo === 4/4 Commit git ===
git add --renormalize . >nul 2>&1
git add .
git update-index --chmod=+x deploy/install-ubuntu.sh deploy/update.sh deploy/backup.sh deploy/restore.sh deploy/garmin-login.sh 2>nul
git commit -m "Mise a jour du dashboard"

start http://localhost
echo.
echo Termine. Le dashboard s'ouvre dans ton navigateur.
pause
exit /b 0

:fail
echo.
echo Echec : copie ce qui est affiche au-dessus et envoie-le a Claude.
pause
exit /b 1
