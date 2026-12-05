#!/usr/bin/env bash
# Panini On-Prem Offline AI Appliance — No-Docker Native Host Fallback Deployer
# Runs local Ollama (Qwen2.5-Coder + DeepSeek-R1), Python FastAPI workers,
# and the Node.js server natively when Docker is not installed.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT_DIR}"

AUTO_INSTALL_OLLAMA="${AUTO_INSTALL_OLLAMA:-1}"
PANINI_CODER_MODEL="${PANINI_CODER_MODEL:-qwen2.5-coder:7b}"
PANINI_REASONER_MODEL="${PANINI_REASONER_MODEL:-deepseek-r1:8b}"
DOWNLOAD_MEDIA_WEIGHTS="${DOWNLOAD_MEDIA_WEIGHTS:-0}"

log() {
  echo "[deploy-native] $*"
}

mkdir -p ./data ./models/hf-cache ./models/gguf-exports ./models/lora-adapters ./data/run

# 1. Ensure Ollama is installed natively (or install on Linux/macOS if permitted)
if ! command -v ollama >/dev/null 2>&1; then
  if [[ "${AUTO_INSTALL_OLLAMA}" == "1" ]] && command -v curl >/dev/null 2>&1; then
    log "Ollama not found; installing native Ollama runtime..."
    curl -fsSL https://ollama.com/install.sh | sh || {
      echo "[deploy-native] ERROR: Could not auto-install Ollama. Install from https://ollama.com/download and re-run." >&2
      exit 1
    }
  else
    echo "[deploy-native] ERROR: Neither Docker nor native Ollama is installed." >&2
    exit 1
  fi
fi

# 2. Start Ollama daemon locally if not already listening
if ! curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  log "Starting native Ollama daemon on 127.0.0.1:11434..."
  nohup ollama serve > ./data/run/ollama.log 2>&1 &
  echo $! > ./data/run/ollama.pid
  for _ in $(seq 1 30); do
    if curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
      break
    fi
    sleep 1
  done
fi

# 3. Bootstrap open-source LLM weights into local Ollama
OLLAMA_CODER_URL="http://127.0.0.1:11434" \
OLLAMA_REASONER_URL="http://127.0.0.1:11434" \
PANINI_CODER_MODEL="${PANINI_CODER_MODEL}" \
PANINI_REASONER_MODEL="${PANINI_REASONER_MODEL}" \
DOWNLOAD_MEDIA_WEIGHTS="${DOWNLOAD_MEDIA_WEIGHTS}" \
MODELS_DIR="${ROOT_DIR}/models" \
bash "${ROOT_DIR}/scripts/bootstrap-models.sh"

# 4. Optionally start lightweight Python sandbox-runner if python3 + fastapi are present
if command -v python3 >/dev/null 2>&1 && python3 -c "import fastapi, uvicorn" 2>/dev/null; then
  if ! curl -fsS http://127.0.0.1:8002/health >/dev/null 2>&1; then
    log "Starting native sandbox-runner on 127.0.0.1:8002..."
    nohup python3 -m uvicorn app:app --app-dir "${ROOT_DIR}/services/sandbox-runner" --host 127.0.0.1 --port 8002 > ./data/run/sandbox.log 2>&1 &
    echo $! > ./data/run/sandbox.pid
  fi
fi

# 5. Start Panini server if port 3000 is not already serving
if ! curl -fsS http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
  log "Installing Node dependencies if needed & starting Panini Studio on http://127.0.0.1:3000..."
  [[ -d node_modules ]] || npm install
  nohup npm run start > ./data/run/panini-app.log 2>&1 &
  echo $! > ./data/run/panini-app.pid
fi

# 6. Run automated post-deployment verification gate
PANINI_GATEWAY_URL="http://127.0.0.1:3000" REQUIRE_ALL_PHASES=0 bash "${ROOT_DIR}/scripts/post-deploy-verify.sh"
log "Native No-Docker deployment complete on http://127.0.0.1:3000"
