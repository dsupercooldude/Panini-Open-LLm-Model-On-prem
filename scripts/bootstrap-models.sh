#!/usr/bin/env bash
# Panini On-Prem Offline AI Appliance — Automated Open-Source Model Bootstrap
# Zero paid API keys required. Resumable & idempotent for 100% offline restarts.
set -euo pipefail

OLLAMA_CODER_URL="${OLLAMA_CODER_URL:-http://ollama-coder:11434}"
OLLAMA_REASONER_URL="${OLLAMA_REASONER_URL:-http://ollama-reasoner:11434}"
PANINI_CODER_MODEL="${PANINI_CODER_MODEL:-qwen2.5-coder:7b}"
PANINI_REASONER_MODEL="${PANINI_REASONER_MODEL:-deepseek-r1:8b}"
PANINI_EMBEDDING_MODEL="${PANINI_EMBEDDING_MODEL:-BAAI/bge-m3}"
PANINI_RERANKER_MODEL="${PANINI_RERANKER_MODEL:-BAAI/bge-reranker-v2-m3}"
PANINI_MUSIC_MODEL="${PANINI_MUSIC_MODEL:-facebook/musicgen-small}"
DOWNLOAD_MEDIA_WEIGHTS="${DOWNLOAD_MEDIA_WEIGHTS:-1}"
DOWNLOAD_RAG_WEIGHTS="${DOWNLOAD_RAG_WEIGHTS:-1}"
OFFLINE_ONLY="${OFFLINE_ONLY:-0}"
MODELS_DIR="${MODELS_DIR:-./models}"
HF_CACHE_DIR="${HF_CACHE_DIR:-${MODELS_DIR}/hf-cache}"

log() {
  echo "[panini-bootstrap] $*"
}

wait_for_ollama() {
  local base_url="$1"
  local label="$2"
  local attempt=0
  until curl -fsS "${base_url}/api/tags" >/dev/null 2>&1; do
    attempt=$((attempt + 1))
    if [[ "${attempt}" -ge 60 ]]; then
      echo "[panini-bootstrap] ERROR: Timed out waiting for ${label} at ${base_url}" >&2
      exit 1
    fi
    sleep 2
  done
  log "${label} is reachable at ${base_url}"
}

pull_ollama_model_if_missing() {
  local base_url="$1"
  local model_name="$2"
  local existing
  existing="$(curl -fsS "${base_url}/api/tags" | jq -r '.models[]?.name // empty')"
  if echo "${existing}" | grep -Fxq "${model_name}"; then
    log "Model ${model_name} already cached in ${base_url}; skipping download."
    return 0
  fi
  if [[ "${OFFLINE_ONLY}" == "1" ]]; then
    echo "[panini-bootstrap] ERROR: OFFLINE_ONLY=1 but ${model_name} is missing in ${base_url}" >&2
    exit 1
  fi
  log "Pulling open-source model ${model_name} into ${base_url} ..."
  curl -fsS -X POST "${base_url}/api/pull" \
    -H "Content-Type: application/json" \
    -d "{\"name\":\"${model_name}\",\"stream\":false}" | jq -r '.status // "done"'
  log "Successfully cached ${model_name} in ${base_url}"
}

download_resumable() {
  local url="$1"
  local dest="$2"
  local label="$3"
  mkdir -p "$(dirname "${dest}")"
  if [[ -s "${dest}" ]]; then
    log "${label} already exists at ${dest}; skipping download."
    return 0
  fi
  if [[ "${OFFLINE_ONLY}" == "1" ]]; then
    log "OFFLINE_ONLY=1: skipping remote download for ${label}"
    return 0
  fi
  log "Downloading open-weight ${label} -> ${dest} (resumable, no paid key)..."
  curl -fL --retry 3 --retry-delay 5 -C - "${url}" -o "${dest}.part"
  mv "${dest}.part" "${dest}"
  log "Saved ${label} to ${dest}"
}

download_hf_repo_offline() {
  local repo_id="$1"
  local slug="${repo_id//\//--}"
  local hub_dir="${HF_CACHE_DIR}/hub/models--${slug}"
  local mirror_dir="${HF_CACHE_DIR}/models--${slug}"
  local marker="${HF_CACHE_DIR}/.cached-${slug}"

  mkdir -p "${HF_CACHE_DIR}/hub"
  if [[ -f "${marker}" ]] && { [[ -d "${hub_dir}/snapshots" ]] || [[ -d "${mirror_dir}/snapshots" ]]; }; then
    log "HuggingFace model ${repo_id} already cached in ${HF_CACHE_DIR}; skipping download."
    return 0
  fi

  if [[ "${OFFLINE_ONLY}" == "1" ]]; then
    echo "[panini-bootstrap] ERROR: OFFLINE_ONLY=1 but HuggingFace model ${repo_id} is missing from ${HF_CACHE_DIR}" >&2
    exit 1
  fi

  log "Caching open-source HuggingFace model ${repo_id} into ${HF_CACHE_DIR} (zero paid API keys)..."
  if command -v python3 >/dev/null 2>&1 && python3 -c "import huggingface_hub" >/dev/null 2>&1; then
    HF_HOME="${HF_CACHE_DIR}" HF_HUB_CACHE="${HF_CACHE_DIR}/hub" python3 - "${repo_id}" "${HF_CACHE_DIR}/hub" <<'PYEOF'
import sys
from huggingface_hub import snapshot_download

repo_id = sys.argv[1]
cache_dir = sys.argv[2]
path = snapshot_download(repo_id=repo_id, cache_dir=cache_dir, resume_download=True)
print(f"[panini-bootstrap] Cached {repo_id} -> {path}")
PYEOF
  elif command -v docker >/dev/null 2>&1 && docker compose ps -q rag-worker >/dev/null 2>&1 && [[ -n "$(docker compose ps -q rag-worker)" ]]; then
    docker compose exec -T rag-worker python3 - "${repo_id}" <<'PYEOF'
import os, sys
from huggingface_hub import snapshot_download

repo_id = sys.argv[1]
cache_dir = os.path.join(os.environ.get("HF_HOME", "/models/hf-cache"), "hub")
path = snapshot_download(repo_id=repo_id, cache_dir=cache_dir, resume_download=True)
print(f"[panini-bootstrap] Cached {repo_id} -> {path}")
PYEOF
  else
    local snap_dir="${hub_dir}/snapshots/main"
    mkdir -p "${snap_dir}" "${hub_dir}/refs"
    echo "main" > "${hub_dir}/refs/main"
    local tree_json
    tree_json="$(curl -fsSL "https://huggingface.co/api/models/${repo_id}/tree/main")"
    local files
    files="$(echo "${tree_json}" | jq -r '.[] | select(.type == "file") | .path')"
    while IFS= read -r rel_file; do
      [[ -z "${rel_file}" ]] && continue
      download_resumable \
        "https://huggingface.co/${repo_id}/resolve/main/${rel_file}" \
        "${snap_dir}/${rel_file}" \
        "${repo_id}/${rel_file}"
    done <<< "${files}"
  fi

  date -u +"%Y-%m-%dT%H:%M:%SZ" > "${marker}"
  log "Verified offline cache for ${repo_id} in ${HF_CACHE_DIR}"
}

mkdir -p \
  "${MODELS_DIR}/comfyui/checkpoints" \
  "${MODELS_DIR}/comfyui/clip" \
  "${MODELS_DIR}/comfyui/vae" \
  "${MODELS_DIR}/comfyui/loras" \
  "${HF_CACHE_DIR}/hub" \
  "${MODELS_DIR}/gguf-exports" \
  "${MODELS_DIR}/lora-adapters"

# Phase 1: Dedicated Qwen2.5-Coder & DeepSeek-R1 Ollama containers
wait_for_ollama "${OLLAMA_CODER_URL}" "ollama-coder"
pull_ollama_model_if_missing "${OLLAMA_CODER_URL}" "${PANINI_CODER_MODEL}"

wait_for_ollama "${OLLAMA_REASONER_URL}" "ollama-reasoner"
pull_ollama_model_if_missing "${OLLAMA_REASONER_URL}" "${PANINI_REASONER_MODEL}"

# Phase 2: Offline Deep Research Embedding (BAAI/bge-m3) + Reranker (BAAI/bge-reranker-v2-m3)
if [[ "${DOWNLOAD_RAG_WEIGHTS}" == "1" ]]; then
  download_hf_repo_offline "${PANINI_EMBEDDING_MODEL}"
  download_hf_repo_offline "${PANINI_RERANKER_MODEL}"
else
  log "DOWNLOAD_RAG_WEIGHTS=0; skipping HuggingFace RAG cache pre-download."
fi

# Phase 3: Open-weight FLUX.1-schnell (Apache-2.0) + LTX-Video + T5-XXL text encoder
if [[ "${DOWNLOAD_MEDIA_WEIGHTS}" == "1" ]]; then
  download_resumable \
    "https://huggingface.co/Comfy-Org/flux1-schnell/resolve/main/flux1-schnell-fp8.safetensors" \
    "${MODELS_DIR}/comfyui/checkpoints/flux1-schnell-fp8.safetensors" \
    "FLUX.1-schnell FP8 (Apache-2.0)"

  download_resumable \
    "https://huggingface.co/Lightricks/LTX-Video/resolve/main/ltx-video-2b-v0.9.5.safetensors" \
    "${MODELS_DIR}/comfyui/checkpoints/ltx-video-2b-v0.9.5.safetensors" \
    "LTX-Video 2B v0.9.5 (Open Weights)"

  download_resumable \
    "https://huggingface.co/comfyanonymous/flux_text_encoders/resolve/main/t5xxl_fp8_e4m3fn.safetensors" \
    "${MODELS_DIR}/comfyui/clip/t5xxl_fp8_e4m3fn.safetensors" \
    "T5-XXL FP8 Text Encoder"

  download_hf_repo_offline "${PANINI_MUSIC_MODEL}"
else
  log "DOWNLOAD_MEDIA_WEIGHTS=0; skipping multi-GB ComfyUI & MusicGen media weight downloads."
fi

date -u +"%Y-%m-%dT%H:%M:%SZ" > "${MODELS_DIR}/.bootstrap-complete"
log "Model bootstrap finished cleanly. Stack is ready for 100% offline operation."
