#!/usr/bin/env bash
# Met à jour le serveur avec la dernière version du repo, sans perte de données.
# Usage : ./deploy/update.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

echo "=== Récupération du code ==="
git pull --ff-only

echo "=== Sauvegarde de sécurité avant mise à jour ==="
bash ./deploy/backup.sh || echo "(sauvegarde impossible, on continue)"

echo "=== Rebuild et redémarrage ==="
docker compose up -d --build --remove-orphans
docker image prune -f >/dev/null

for i in $(seq 1 40); do
  curl -fsS http://127.0.0.1/api/health >/dev/null 2>&1 && { echo "API OK"; break; }
  sleep 3
  [[ $i -eq 40 ]] && { echo "L'API ne répond pas : docker compose logs api" >&2; exit 1; }
done
docker compose ps
