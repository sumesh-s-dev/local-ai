#!/usr/bin/env bash
# Build native Rust STT worker (whisper.cpp via whisper-rs).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
export PATH="${ROOT}/.tools/cmake/bin:${PATH}"
mkdir -p "${ROOT}/bin"
(cd "${ROOT}/crates/local-ai-stt" && cargo build --release)
install -m755 "${ROOT}/crates/local-ai-stt/target/release/local-ai-stt" "${ROOT}/bin/local-ai-stt"
echo "Installed ${ROOT}/bin/local-ai-stt"