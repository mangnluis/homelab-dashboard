#!/usr/bin/env bash
# Installation complète de l'OptiPlex en serveur 24/24.
# À lancer une fois, depuis le dossier du repo cloné :  sudo ./deploy/install-ubuntu.sh
# Relançable sans risque : chaque étape vérifie ce qui est déjà fait.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OWNER="${SUDO_USER:-$USER}"

if [[ $EUID -ne 0 ]]; then
  echo "Lance ce script avec sudo : sudo ./deploy/install-ubuntu.sh" >&2
  exit 1
fi

step() { printf '\n\033[1;34m=== %s ===\033[0m\n' "$1"; }

step "1/6 Docker Engine + Compose (dépôt officiel Docker)"
if ! command -v docker >/dev/null 2>&1; then
  apt-get update
  apt-get install -y ca-certificates curl
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  tee /etc/apt/sources.list.d/docker.sources >/dev/null <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
else
  echo "Docker déjà installé : $(docker --version)"
fi
systemctl enable --now docker containerd   # démarre au boot
usermod -aG docker "$OWNER"                 # docker sans sudo (après reconnexion)

step "2/6 Serveur 24/24 : pas de veille, fuseau horaire, mises à jour de sécurité"
systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target >/dev/null
timedatectl set-timezone Europe/Paris
apt-get install -y unattended-upgrades
dpkg-reconfigure -f noninteractive unattended-upgrades
# Journal système limité à 200 Mo
mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nSystemMaxUse=200M\n' > /etc/systemd/journald.conf.d/size.conf
systemctl restart systemd-journald

# SSH pour administrer le serveur et copier des fichiers depuis le PC
apt-get install -y openssh-server git
systemctl enable --now ssh

step "3/6 Tailscale (accès depuis ton téléphone et ton PC)"
if ! command -v tailscale >/dev/null 2>&1; then
  curl -fsSL https://tailscale.com/install.sh | sh
fi
systemctl enable --now tailscaled
if tailscale status >/dev/null 2>&1; then
  echo "Tailscale connecté : $(tailscale ip -4 | head -n1)"
else
  echo ">> Tailscale pas encore connecté : lance 'sudo tailscale up' et ouvre le lien affiché."
fi

step "4/6 Fichier .env"
cd "$REPO_DIR"
if [[ ! -f .env ]]; then
  cp .env.example .env
  sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 24)|" .env
  sed -i "s|^LEADS_API_KEY=.*|LEADS_API_KEY=$(openssl rand -hex 32)|" .env
  echo ".env créé avec un mot de passe Postgres et une clé API générés."
else
  echo ".env déjà présent, conservé."
fi
chmod 600 .env
mkdir -p backups
chown -R "$OWNER": .env backups

step "5/6 Build et démarrage des conteneurs"
docker compose up -d --build --remove-orphans

step "6/6 Vérification"
for i in $(seq 1 60); do
  if curl -fsS http://127.0.0.1/api/health >/dev/null 2>&1; then
    echo "API OK"
    break
  fi
  sleep 3
  [[ $i -eq 60 ]] && { echo "L'API ne répond pas : docker compose logs api" >&2; exit 1; }
done
docker compose ps

TS_NAME="$(tailscale status --json 2>/dev/null | grep -m1 '"DNSName"' | cut -d'"' -f4 | sed 's/\.$//' || true)"
cat <<EOF

Installation terminée.
  - Dashboard (sur le serveur uniquement) : http://127.0.0.1
  - Téléphone / PC : https://${TS_NAME:-<machine>.<tailnet>.ts.net} après l'étape 3 ci-dessous
  - Sauvegardes          : $REPO_DIR/backups (chaque nuit à 3 h, 14 jours)

Étapes restantes :
  1. Connexion Garmin (une fois)    : bash deploy/garmin-login.sh
  2. Reprendre les données du PC    : bash deploy/restore.sh backups/<fichier>.dump
  3. Accès téléphone/PC (obligatoire) : sudo bash deploy/enable-https.sh
  4. Déconnecte-toi / reconnecte-toi pour utiliser docker sans sudo.
  5. BIOS de l'OptiPlex : "AC Recovery" sur "Power On" (redémarrage après coupure).
EOF
