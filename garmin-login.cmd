@echo off
setlocal
cd /d "%~dp0"
title Homelab - connexion Garmin

echo.
echo Connexion unique a Garmin Connect.
echo Ton mot de passe n'est stocke nulle part : seuls des jetons de session
echo sont enregistres dans le volume Docker du worker.
echo.

echo === 1/3 Build de l'image (nouvelle version de garminconnect) ===
docker compose build worker
if errorlevel 1 goto :fail

echo.
echo === 2/3 Connexion (email, mot de passe, puis code MFA si demande) ===
docker compose run --rm worker python -m app.garmin_login
if errorlevel 1 goto :fail

echo.
echo === 3/3 Premiere synchro (30 jours + 1 an d'activites, 1 a 3 min) ===
docker compose up -d --force-recreate worker
echo Attente de 60 s avant de lire les logs...
timeout /t 60 >nul
docker compose logs --tail 15 worker
echo.
echo Si tu vois "Garmin : ... synchronises", c'est bon : ouvre http://localhost/#sport
pause
exit /b 0

:fail
echo.
echo Echec : envoie une capture de cette fenetre a Claude.
pause
exit /b 1
