#!/usr/bin/env bash
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN="$DIR/bin/llama-server"

# Active model + server tuning from ~/llm/local-ai-models.json (Settings → Models).
if [[ -f "$DIR/model-config.js" ]]; then
  # shellcheck disable=SC1090
  eval "$(node "$DIR/model-config.js" shell-env 2>/dev/null)" || true
fi

MODEL="${MODEL:-$DIR/models/Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf}"
MMPROJ="${MMPROJ:-$DIR/models/mmproj-Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-BF16.gguf}"
PORT="${PORT:-8081}"
HOST="${HOST:-0.0.0.0}"

CTX="${CTX:-24576}"
NP="${NP:-1}"
BATCH="${BATCH:-512}"
UBATCH="${UBATCH:-256}"
THREADS="${THREADS:-6}"
CACHE_REUSE="${CACHE_REUSE:-256}"
NGL="${NGL:-99}"
MMPROJ_ON_GPU="${MMPROJ_ON_GPU:-1}"
IMAGE_MIN_TOKENS="${IMAGE_MIN_TOKENS:-512}"
CTK="${CTK:-q8_0}"
CTV="${CTV:-q8_0}"

if [ ! -f "$MODEL" ]; then
    echo "Error: Model file not found at $MODEL"
    exit 1
fi

echo "=========================================================="
echo " Starting Qwen 3.5 9B Uncensored Multimodal Server"
echo " Web UI & API URL: http://$HOST:$PORT"
echo " Model: $MODEL"
echo " OpenAI API Endpoint: http://$HOST:$PORT/v1"
echo " ctx=$CTX np=$NP batch=$BATCH/$UBATCH kv=$CTK/$CTV cache-reuse=$CACHE_REUSE ngl=$NGL"
echo "=========================================================="

DEVICE="${LLAMA_DEVICE:-Vulkan1}"

MMPROJ_ARGS=()
if [ -n "${MMPROJ:-}" ] && [ -f "$MMPROJ" ]; then
  MMPROJ_ARGS=(--mmproj "$MMPROJ")
  if [ "$MMPROJ_ON_GPU" = "1" ]; then
    MMPROJ_ARGS+=(--no-mmproj-offload)
  fi
fi

exec "$BIN" \
    -m "$MODEL" \
    "${MMPROJ_ARGS[@]}" \
    --host "$HOST" \
    --port "$PORT" \
    --device "$DEVICE" \
    -ngl "$NGL" \
    -c "$CTX" -np "$NP" \
    -b "$BATCH" -ub "$UBATCH" \
    -fit on -fitt 300 \
    -fa on \
    -ctk "$CTK" -ctv "$CTV" \
    --cache-reuse "$CACHE_REUSE" \
    -t "$THREADS" -tb "$THREADS" \
    --jinja \
    --image-min-tokens "$IMAGE_MIN_TOKENS" \
    "$@"