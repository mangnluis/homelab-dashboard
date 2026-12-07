#!/usr/bin/env bash
# Restaure une sauvegarde (.dump) : remplace TOUTES les données actuelles.
# Usage : ./deploy/restore.sh backups/homelab_2026-12-07.dump
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

dump="${1:-}"
if [[ -z "$dump" || ! -f "$dump" ]]; then
  echo "Usage : ./deploy/restore.sh <fichier .dump>" >&2
  ls -1t backups/*.dump 2>/dev/null | head -n 5 | sed 's/^/  disponible : /'
  exit 1
fi

read -r -p "Remplacer toutes les données actuelles par $dump ? [o/N] " answer
[[ "$answer" =~ ^[oOyY]$ ]] || { echo "Annulé."; exit 0; }

bash ./deploy/backup.sh  # filet de sécurité avant d'écraser

docker compose stop api worker
status=0
docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' < "$dump" || status=$?
docker compose start api worker
if [[ $status -ne 0 ]]; then
  echo "pg_restore a signalé des erreurs (code $status) : vérifie le dashboard." >&2
  exit $status
fi
echo "Restauration terminée."
