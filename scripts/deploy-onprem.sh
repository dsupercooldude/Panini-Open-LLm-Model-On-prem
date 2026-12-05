#!/usr/bin/env bash
# Panini On-Prem Offline AI Appliance — One-Command Automated Deployer
# - Auto-prepopulates .env with zero prompts (generates local admin secret if missing)
# - Detects Docker & NVIDIA GPU automatically
# - If Docker is missing: installs Docker (when AUTO_INSTALL_DOCKER=1) OR falls back cleanly to No-Docker Native Mode (scripts/deploy-native.sh)
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT_DIR}"

NO_DOCKER=0
AUTO_INSTALL_DOCKER="${AUTO_INSTALL_DOCKER:-0}"
for arg in "$@"; do
  case "${arg}" in
    --no-docker) NO_DOCKER=1 ;;
    --install-docker) AUTO_INSTALL_DOCKER=1 ;;
  esac
done

log() {
  echo "[deploy-onprem] $*"
}

ensure_prepopulated_env() {
  if [[ ! -f .env ]]; then
    if [[ -f docker/onprem.env.defaults ]]; then
      cp docker/onprem.env.defaults .env
      log "Auto-created .env from docker/onprem.env.defaults (zero prompts)."
    else
      touch .env
    fi
  fi
  # Ensure a local non-empty admin password exists in .env if NODE_ENV=production is ever enabled
  if ! grep -qE '^PANINI_ADMIN_PASSWORD=.{16,}' .env 2>/dev/null; then
    local gen_pw
    if command -v openssl >/dev/null 2>&1; then
      gen_pw="$(openssl rand -hex 20)"
    else
      gen_pw="$(tr -dc 'A-Za-z0-9' </dev/urandom | head -c 32 || echo 'panini-local-appliance-change-me-32')"
    fi
    if grep -qE '^#?\s*PANINI_ADMIN_PASSWORD=' .env 2>/dev/null; then
      sed -i.bak -E "s|^#?\s*PANINI_ADMIN_PASSWORD=.*|PANINI_ADMIN_PASSWORD=${gen_pw}|" .env && rm -f .env.bak
    else
      echo "PANINI_ADMIN_PASSWORD=${gen_pw}" >> .env
    fi
    log "Auto-populated local PANINI_ADMIN_PASSWORD in .env."
  fi
}

ensure_prepopulated_env

if [[ "${NO_DOCKER}" == "1" ]]; then
  log "--no-docker specified; running native bare-metal deployer..."
  exec bash "${ROOT_DIR}/scripts/deploy-native.sh"
fi

# Handle missing Docker CLI
if ! command -v docker >/dev/null 2>&1; then
  if [[ "${AUTO_INSTALL_DOCKER}" == "1" ]] && [[ "$(uname -s)" == "Linux" ]]; then
    log "Docker not found and AUTO_INSTALL_DOCKER=1; installing Docker Engine..."
    if [[ "$(id -u)" -eq 0 ]]; then
      curl -fsSL https://get.docker.com | sh
    elif command -v sudo >/dev/null 2>&1; then
      curl -fsSL https://get.docker.com | sudo sh
    else
      log "No root/sudo privileges to install Docker; falling back to native No-Docker mode."
      exec bash "${ROOT_DIR}/scripts/deploy-native.sh"
    fi
  else
    log "Docker is NOT installed on this machine."
    log "Automatically falling back to No-Docker Native Mode (scripts/deploy-native.sh)..."
    log "(Tip: pass --install-docker or set AUTO_INSTALL_DOCKER=1 on Linux to auto-install Docker.)"
    exec bash "${ROOT_DIR}/scripts/deploy-native.sh"
  fi
fi

# Check Docker Compose v2 and running daemon
if ! docker compose version >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
  log "Docker daemon or Compose v2 is not running/available on this machine."
  log "Automatically falling back to No-Docker Native Mode (scripts/deploy-native.sh)..."
  exec bash "${ROOT_DIR}/scripts/deploy-native.sh"
fi

# Create persistent host volumes for offline models & SQLite/Qdrant state
mkdir -p \
  ./data/qdrant \
  ./data/docs \
  ./data/comfyui-output \
  ./models/ollama-coder \
  ./models/ollama-reasoner \
  ./models/comfyui/checkpoints \
  ./models/comfyui/clip \
  ./models/comfyui/vae \
  ./models/comfyui/loras \
  ./models/hf-cache \
  ./models/gguf-exports \
  ./models/lora-adapters

COMPOSE_FILES=(-f docker-compose.yml)
if command -v nvidia-smi >/dev/null 2>&1 && nvidia-smi >/dev/null 2>&1; then
  log "NVIDIA GPU detected; enabling GPU passthrough override (docker-compose.gpu.yml)."
  COMPOSE_FILES+=(-f docker-compose.gpu.yml)
else
  log "No NVIDIA GPU detected; deploying in CPU-compatible fallback mode."
fi

log "Step 1/5: Building all Phase 1–4 container images..."
docker compose "${COMPOSE_FILES[@]}" build

log "Step 2/5: Starting Ollama model pools (ollama-coder & ollama-reasoner)..."
docker compose "${COMPOSE_FILES[@]}" up -d ollama-coder ollama-reasoner

log "Step 3/5: Downloading free/open-source local models (resumable & idempotent)..."
docker compose "${COMPOSE_FILES[@]}" --profile bootstrap run --rm model-bootstrap

log "Step 4/5: Starting complete multi-container stack + NGINX internal load balancer..."
docker compose "${COMPOSE_FILES[@]}" up -d

log "Step 5/5: Running automated post-deployment verification suite..."
docker compose "${COMPOSE_FILES[@]}" --profile verify run --rm post-deploy-verifier

log "Deployment complete! Open http://localhost:${PANINI_PUBLIC_PORT:-3000} in your browser."
