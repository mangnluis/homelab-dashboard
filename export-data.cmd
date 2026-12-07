@echo off
setlocal
cd /d "%~dp0"
title Homelab - export des donnees du PC

rem Exporte la base du PC (leads, finances, taches...) pour la reprendre sur l'OptiPlex.
if not exist backups mkdir backups
echo Export de la base en cours...
docker compose exec -T db sh -c "pg_dump -U \"$POSTGRES_USER\" -d \"$POSTGRES_DB\" -Fc" > backups\pc-export.dump
if errorlevel 1 goto :fail

for %%F in (backups\pc-export.dump) do echo OK : %%~fF (%%~zF octets)
echo.
echo Copie-le sur le serveur (remplace louis par ton utilisateur Ubuntu) :
echo   scp backups\pc-export.dump louis@optiplex:~/homelab-dashboard/backups/
echo Puis sur le serveur :
echo   bash deploy/restore.sh backups/pc-export.dump
pause
exit /b 0

:fail
echo Echec de l'export : les conteneurs tournent-ils ? (start-local.cmd)
pause
exit /b 1
