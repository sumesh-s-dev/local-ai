#!/usr/bin/env bash
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN="$DIR/bin/llama-cli"
MODEL="$DIR/models/Qwen3.5-4B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf"
MMPROJ="$DIR/models/mmproj-Qwen3.5-4B-Uncensored-HauhauCS-Aggressive-BF16.gguf"

if [ ! -f "$MODEL" ]; then
    echo "Error: Model file not found at $MODEL"
    echo "Please wait for the download to finish or run: $DIR/.venv/bin/python $DIR/download_model.py"
    exit 1
fi

echo "=========================================================="
echo " Starting Qwen 3.5 4B Uncensored (Terminal Chat)"
echo " Model: $MODEL"
echo " Press Ctrl+C to exit."
echo "=========================================================="

# Parameters recommended by official Qwen / model author:
# temp=0.6, top_p=0.95, top_k=20, min_p=0
# -ngl 99 offloads layers to GPU (Vulkan/Intel iGPU or CUDA)
# -c 8192 sets context window size
# -t 8 sets thread count for CPU
DEVICE="${LLAMA_DEVICE:-Vulkan1}"

"$BIN" \
    -m "$MODEL" \
    --mmproj "$MMPROJ" \
    --device "$DEVICE" \
    -c 8192 \
    -ngl 99 \
    -t 8 \
    --temp 0.6 \
    --top-p 0.95 \
    --top-k 20 \
    --min-p 0.0 \
    -cnv \
    --color \
    "$@"
