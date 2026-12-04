#!/usr/bin/env bash
# Build native Local AI stack (Rust UI + STT worker).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
export PATH="${ROOT}/.tools/cmake/bin:${PATH}"
mkdir -p "${ROOT}/bin"
(cd "${ROOT}" && cargo build --release -p local-ai-app -p local-ai-stt)
install -m755 "${ROOT}/target/release/local-ai-app" "${ROOT}/bin/local-ai-app"
install -m755 "${ROOT}/target/release/local-ai-stt" "${ROOT}/bin/local-ai-stt"
echo "Installed:"
echo "  ${ROOT}/bin/local-ai-app   (native chat — no HTML)"
echo "  ${ROOT}/bin/local-ai-stt"