#!/usr/bin/env bash
# Adresse HTTPS privée via Tailscale : https://<machine>.<tailnet>.ts.net
# Visible uniquement par tes appareils connectés à ton compte Tailscale
# (rien n'est exposé sur Internet). Persiste après un redémarrage.
# Prérequis : MagicDNS + "HTTPS Certificates" activés sur https://login.tailscale.com/admin/dns
# (sinon la commande affiche un lien pour les activer).
# Usage : sudo bash deploy/enable-https.sh
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "Lance ce script avec sudo : sudo bash deploy/enable-https.sh" >&2
  exit 1
fi

# sudo ne transmet pas l'environnement : on lit WEB_PORT dans .env
ENV_FILE="$(dirname "${BASH_SOURCE[0]}")/../.env"
PORT="${WEB_PORT:-$(grep -E '^WEB_PORT=' "$ENV_FILE" 2>/dev/null | cut -d= -f2 | tr -d '[:space:]')}"
PORT="${PORT:-80}"
# Le conteneur web n'écoute que sur 127.0.0.1 : Tailscale Serve le relaie en HTTPS
tailscale serve --bg "http://127.0.0.1:${PORT}"

NAME="$(tailscale status --json | grep -m1 '"DNSName"' | cut -d'"' -f4 | sed 's/\.$//')"
echo
echo "Dashboard en HTTPS : https://${NAME}"
echo "Ouvre cette adresse sur ton téléphone et ton PC (Tailscale connecté)."
echo "Pour désactiver : sudo tailscale serve --https=443 off"
