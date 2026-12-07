#!/usr/bin/env bash
# Sauvegarde immédiate de la base dans backups/ (en plus de celle de chaque nuit).
# Usage : ./deploy/backup.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
mkdir -p backups

file="backups/manual_$(date +%F_%H%M).dump"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$file"
echo "Sauvegarde : $file ($(du -h "$file" | cut -f1))"
