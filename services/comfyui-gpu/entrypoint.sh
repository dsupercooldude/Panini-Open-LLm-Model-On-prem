#!/usr/bin/env bash
set -euo pipefail

PORT="${COMFYUI_PORT:-8188}"
EXTRA_ARGS=()

# Automatically use GPU if CUDA is available, else fall back cleanly to CPU mode
if ! python3 -c "import torch, sys; sys.exit(0 if torch.cuda.is_available() else 1)" 2>/dev/null; then
  if [[ "${COMFYUI_CPU_FALLBACK:-1}" == "1" ]]; then
    echo "[comfyui-gpu] No CUDA GPU detected; starting ComfyUI with --cpu fallback."
    EXTRA_ARGS+=(--cpu)
  fi
fi

exec python3 /opt/ComfyUI/main.py \
  --listen 0.0.0.0 \
  --port "${PORT}" \
  --disable-auto-launch \
  "${EXTRA_ARGS[@]}"
