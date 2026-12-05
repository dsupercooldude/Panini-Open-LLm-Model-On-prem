#!/usr/bin/env bash
# Panini On-Prem Offline AI Appliance — Automated Post-Deployment Verification Gate
# Iterates through every container defined in environment config, pings health endpoints,
# logs all per-container results & verification summaries to the central logging system,
# validates internal load-balancer routing, zero paid APIs, and confirms >= 1 active local model.
set -euo pipefail

PANINI_GATEWAY_URL="${PANINI_GATEWAY_URL:-http://127.0.0.1:3000}"
REQUIRE_ALL_PHASES="${REQUIRE_ALL_PHASES:-1}"
COOKIE_JAR="/tmp/panini-verify-cookies.txt"

cleanup() {
  rm -f "${COOKIE_JAR}"
}
trap cleanup EXIT

log() {
  echo "[post-deploy-verify] $*"
}

post_central_log() {
  local severity="$1"
  local subsystem="$2"
  local message="$3"
  local payload
  if command -v jq >/dev/null 2>&1; then
    payload="$(jq -cn --arg sev "$severity" --arg sub "$subsystem" --arg msg "$message" '{severity:$sev,subsystem:$sub,message:$msg}')"
  else
    local esc_msg="${message//\\/\\\\}"
    esc_msg="${esc_msg//\"/\\\"}"
    payload="{\"severity\":\"${severity}\",\"subsystem\":\"${subsystem}\",\"message\":\"${esc_msg}\"}"
  fi
  curl -fsS -b "${COOKIE_JAR}" -X POST "${PANINI_GATEWAY_URL}/api/logs/central" \
    -H "Content-Type: application/json" \
    -H "Origin: ${PANINI_GATEWAY_URL}" \
    -d "${payload}" >/dev/null 2>&1 || true
}

log "Waiting for Panini gateway at ${PANINI_GATEWAY_URL}/api/health ..."
attempt=0
until curl -fsS "${PANINI_GATEWAY_URL}/api/health" >/dev/null 2>&1; do
  attempt=$((attempt + 1))
  if [[ "${attempt}" -ge 60 ]]; then
    echo "[post-deploy-verify] ERROR: Panini gateway did not become healthy in time." >&2
    exit 1
  fi
  sleep 2
done
log "Panini gateway healthcheck passed."

# Optional session login if production auth is enabled
if [[ -n "${PANINI_ADMIN_PASSWORD:-}" ]]; then
  log "Authenticating admin session for post-deployment checks..."
  curl -fsS -c "${COOKIE_JAR}" -X POST "${PANINI_GATEWAY_URL}/api/auth/login" \
    -H "Content-Type: application/json" \
    -H "Origin: ${PANINI_GATEWAY_URL}" \
    -H "X-Forwarded-Proto: https" \
    -d "{\"username\":\"${PANINI_ADMIN_USERNAME:-admin}\",\"password\":\"${PANINI_ADMIN_PASSWORD}\"}" >/dev/null || true
fi

# 1. Iterate through defined container endpoints from env config and ping health endpoints
CONTAINER_SPECS=(
  "ollama-coder|${PANINI_OLLAMA_CODER_URLS:-http://127.0.0.1:11434}|/api/tags|required"
  "ollama-reasoner|${PANINI_OLLAMA_REASONER_URLS:-http://127.0.0.1:11434}|/api/tags|required"
  "rag-worker|${PANINI_RAG_WORKER_URLS:-http://127.0.0.1:8001}|/health|required"
  "sandbox-runner|${PANINI_SANDBOX_URLS:-http://127.0.0.1:8002}|/health|required"
  "comfyui-gpu|${PANINI_COMFYUI_URLS:-http://127.0.0.1:8188}|/system_stats|required"
  "audio-worker|${PANINI_AUDIO_WORKER_URLS:-http://127.0.0.1:8003}|/health|required"
  "music-worker|${PANINI_MUSIC_WORKER_URLS:-http://127.0.0.1:8005}|/health|required"
  "lora-trainer|${PANINI_TRAINER_URLS:-http://127.0.0.1:8004}|/health|required"
)
if [[ -n "${QDRANT_URL:-}" ]]; then
  CONTAINER_SPECS+=("qdrant|${QDRANT_URL}|/healthz|required")
fi

log "Iterating defined container list and pinging health endpoints (REQUIRE_ALL_PHASES=${REQUIRE_ALL_PHASES})..."
ping_pass=0
ping_total=0

for spec in "${CONTAINER_SPECS[@]}"; do
  IFS='|' read -r svc_name raw_urls health_path criticality <<<"${spec}"
  IFS=',' read -ra url_list <<<"${raw_urls}"
  for base_url in "${url_list[@]}"; do
    base_url="$(echo "${base_url}" | xargs)"
    [[ -z "${base_url}" ]] && continue
    ping_total=$((ping_total + 1))
    target_url="${base_url%/}${health_path}"
    start_ms=$(($(date +%s%N 2>/dev/null || echo "$(date +%s)000000000") / 1000000))
    if http_code="$(curl -sS -o /dev/null -w "%{http_code}" --max-time 4 "${target_url}" 2>/dev/null)" && [[ "${http_code}" =~ ^2[0-9][0-9]$ ]]; then
      end_ms=$(($(date +%s%N 2>/dev/null || echo "$(date +%s)000000000") / 1000000))
      latency_ms=$((end_ms - start_ms))
      ping_pass=$((ping_pass + 1))
      msg="[SCRIPT-PING] ${svc_name} (${target_url}) -> HTTP ${http_code} (${latency_ms}ms)"
      log "PASS: ${msg}"
      post_central_log "INFO" "ContainerMesh" "${msg}"
    else
      end_ms=$(($(date +%s%N 2>/dev/null || echo "$(date +%s)000000000") / 1000000))
      latency_ms=$((end_ms - start_ms))
      sev="WARN"
      [[ "${criticality}" == "required" || "${REQUIRE_ALL_PHASES}" == "1" ]] && sev="CRITICAL"
      msg="[SCRIPT-PING] ${svc_name} (${target_url}) -> UNREACHABLE (${latency_ms}ms)"
      log "FAIL: ${msg}"
      post_central_log "${sev}" "ContainerMesh" "${msg}"
    fi
  done
done

post_central_log "INFO" "CICD" "[SCRIPT-VERIFY] Container ping sweep finished: ${ping_pass}/${ping_total} endpoints responded HTTP 2xx."

# 2. Verify feature & model-aware internal load balancer routing across all container pools
verify_route() {
  local prompt="$1"
  local expected_pool="$2"
  local actual_pool
  actual_pool="$(curl -fsS -b "${COOKIE_JAR}" -X POST "${PANINI_GATEWAY_URL}/api/onprem/route" \
    -H "Content-Type: application/json" \
    -H "Origin: ${PANINI_GATEWAY_URL}" \
    -d "{\"prompt\":\"${prompt}\"}" | jq -r '.decision.poolId')"
  if [[ "${actual_pool}" != "${expected_pool}" ]]; then
    echo "[post-deploy-verify] FAIL: Prompt '${prompt}' routed to '${actual_pool}', expected '${expected_pool}'." >&2
    post_central_log "CRITICAL" "CICD" "[SCRIPT-VERIFY] Load-balancer routing failed for '${prompt}' (got ${actual_pool}, expected ${expected_pool})."
    exit 1
  fi
  log "Load-balancer route verified: '${prompt}' -> ${actual_pool}"
}

verify_route "Write a Rust binary search function" "llm_coder"
verify_route "Generate a cinematic video clip using LTX-Video" "media_gpu"
verify_route "Run deep research across local PDF documents" "rag_research"
verify_route "Compose a synthwave instrumental music track" "music_worker"
verify_route "Fine-tune a LoRA adapter and export GGUF" "lora_trainer"

# 3. Verify active Phase 2 Sandbox execution round-trip through the gateway
log "Verifying Phase 2 Sandbox round-trip via ${PANINI_GATEWAY_URL}/api/onprem/phase2/sandbox/exec ..."
SANDBOX_OUT="$(curl -sS -b "${COOKIE_JAR}" -X POST "${PANINI_GATEWAY_URL}/api/onprem/phase2/sandbox/exec" \
  -H "Content-Type: application/json" \
  -H "Origin: ${PANINI_GATEWAY_URL}" \
  -d '{"language":"python","code":"print(6*7)"}' 2>/dev/null || echo '{"ok":false}')"
SANDBOX_OK="$(echo "${SANDBOX_OUT}" | jq -r '.ok // false')"
if [[ "${SANDBOX_OK}" == "true" ]]; then
  log "PASS: Phase 2 sandbox round-trip executed cleanly."
  post_central_log "INFO" "CICD" "[SCRIPT-ROUNDTRIP] Phase 2 sandbox executed Python verification cleanly."
else
  log "WARN/FAIL: Phase 2 sandbox round-trip failed: ${SANDBOX_OUT}"
  post_central_log "CRITICAL" "CICD" "[SCRIPT-ROUNDTRIP] Phase 2 sandbox round-trip failed."
  if [[ "${REQUIRE_ALL_PHASES}" == "1" ]]; then
    echo "[post-deploy-verify] ERROR: Phase 2 sandbox round-trip required when REQUIRE_ALL_PHASES=1." >&2
    exit 1
  fi
fi

# 4. Run full cluster post-deployment verification, live Phase 4 evaluation & central SQLite logging
REQ_ALL_BOOL="false"
if [[ "${REQUIRE_ALL_PHASES}" == "1" ]]; then
  REQ_ALL_BOOL="true"
fi

log "Running full Phase 1–4 diagnostics verification & central audit log (${PANINI_GATEWAY_URL}/api/onprem/diagnostics/verify, requireAllPhases=${REQ_ALL_BOOL})..."
REPORT_JSON="$(curl -fsS -b "${COOKIE_JAR}" -X POST "${PANINI_GATEWAY_URL}/api/onprem/diagnostics/verify" \
  -H "Content-Type: application/json" \
  -H "Origin: ${PANINI_GATEWAY_URL}" \
  -d "{\"requireAllPhases\":${REQ_ALL_BOOL}}")"

echo "${REPORT_JSON}" | jq -r '.report.checks[] | "  [\(if .passed then "PASS" else "FAIL" end)] [\(.phase)] \(.name) (\(.latencyMs)ms) — \(.detail)"'

OVERALL_PASSED="$(echo "${REPORT_JSON}" | jq -r '.report.overallPassed')"
AT_LEAST_ONE_MODEL="$(echo "${REPORT_JSON}" | jq -r '.report.atLeastOneActiveModelWorking')"
ZERO_PAID="$(echo "${REPORT_JSON}" | jq -r '.report.zeroPaidFeaturesEnforced')"
ACTIVE_MODELS="$(echo "${REPORT_JSON}" | jq -r '.report.activeWorkingModels | join(", ")')"

# Run & log live Phase 4 evaluation snapshot to SQLite phase4_eval_runs
EVAL_JSON="$(curl -sS -b "${COOKIE_JAR}" -X POST "${PANINI_GATEWAY_URL}/api/onprem/phase4/eval" \
  -H "Content-Type: application/json" \
  -H "Origin: ${PANINI_GATEWAY_URL}" \
  -d '{}' 2>/dev/null || echo '{"ok":false}')"
EVAL_ID="$(echo "${EVAL_JSON}" | jq -r '.evalRun.evalId // "none"')"
EVAL_ACC="$(echo "${EVAL_JSON}" | jq -r '.evalRun.accuracyPct // 0')"
log "Phase 4 Live Evaluation Recorded: ${EVAL_ID} (${EVAL_ACC}%)"

log "Zero Paid APIs Enforced: ${ZERO_PAID}"
log "At Least One Active Local Model Working: ${AT_LEAST_ONE_MODEL} (${ACTIVE_MODELS:-none})"
log "Overall Verification Passed: ${OVERALL_PASSED}"

if [[ "${ZERO_PAID}" != "true" || "${AT_LEAST_ONE_MODEL}" != "true" || "${OVERALL_PASSED}" != "true" ]]; then
  echo "[post-deploy-verify] ERROR: Post-deployment gate failed. Ensure all Phase 1-4 services and >=1 local model are active." >&2
  post_central_log "CRITICAL" "CICD" "[SCRIPT-VERIFY] Strict gate failed (overallPassed=${OVERALL_PASSED}, activeModels=${ACTIVE_MODELS:-none}, requireAllPhases=${REQUIRE_ALL_BOOL})."
  exit 1
fi

log "SUCCESS: All strict Phase 1-4 post-deployment checks passed, central SQLite logs updated, and local inference is active."
