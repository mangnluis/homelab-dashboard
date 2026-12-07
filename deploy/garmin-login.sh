#!/usr/bin/env bash
# Connexion unique à Garmin Connect sur le serveur (email, mot de passe, code MFA).
# Seuls des jetons de session sont gardés (volume Docker garmin_tokens).
# Usage : ./deploy/garmin-login.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

docker compose build worker
docker compose run --rm worker python -m app.garmin_login
docker compose up -d --force-recreate worker

echo "Première synchro en cours (1 à 3 min). Suivi : docker compose logs -f worker"
