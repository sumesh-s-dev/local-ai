# Local Qwen 3.5 9B — performance tuning (your stack)

Sources: [llama.cpp #23147](https://github.com/ggml-org/llama.cpp/discussions/23147), [r/LocalLLaMA dual-GPU Vulkan](https://www.reddit.com/r/LocalLLaMA/comments/1swzjnu/), [RX 6700 XT guide](https://github.com/marchah/Proxmox/blob/main/rx-6700-xt/README.md), [Vulkan RDNA4 sweeps](https://github.com/albertgracia/llama.cpp-Vulkan-AMD-RDNA4-Tunning-Benchmarking), [Qwen MTP guide](https://github.com/lyesrock/qwen-mtp-tuning-guide), [multimodal cache reuse PR #31621](https://github.com/ggml-org/llama.cpp/pull/31621).

## What you run today

| Layer | Settings |
|--------|----------|
| **Server** | `run_server.sh` → llama-server b11785, Vulkan, Q4_K_M + mmproj BF16 |
| **Context** | 24 576 tokens, **1 parallel slot** (`-np 1`) — best for single-user IDE + full context (do not use auto `np=4` with vision on limited VRAM) |
| **Prefill** | `-b 512 -ub 256` — recommended for long context on Vulkan Qwen 9B |
| **KV cache** | `q8_0` / `q8_0` — fits vision + 24k on ~12–16 GB; use `q4_0` only if you must squeeze more context |
| **Reuse** | `--cache-reuse 256` requested; on **build b11785** with mmproj loaded the server logs `cache_reuse … disabled` for multimodal. You still get **prompt cache** via API `cache_prompt: true` and LCP-style hits on text turns. Newer llama.cpp builds (PR #31621) re-enable reuse for **text-only** prompts while vision is loaded. |
| **Client** | IDE extension: `cache_prompt: true`, only **latest** user message keeps images, JPEG ~1120px, history without huge base64; **Settings → Max context** (2048 max output) for most paste/history on 24k |

Your logs already show **~26 tok/s** generation and **LCP cache hits** (~154 tok/s on short follow-ups).

## If something is slow or OOM

```bash
# Vision load fails (Vulkan OOM on mmproj) — keep main model on GPU, vision on CPU:
MMPROJ_ON_GPU=0 systemctl --user restart qwen-llm.service

# More context headroom (slower, more VRAM):
CTK=q4_0 CTV=q4_0 systemctl --user restart qwen-llm.service

# Shorter context (faster, less VRAM):
CTX=16384 systemctl --user restart qwen-llm.service
```

## IDE usage (matches server)

- **Fast** effort → thinking off, lower `max_tokens` — use for chat + screenshots.
- **Medium / Max** → thinking on — agent + multi-tool turns.
- **Agent** mode + full permissions (default) — no approval stalls.
- Attach images via **+ Attach** or paste; do not rely on filename-only in the prompt.
- Server `--image-min-tokens` (default **512**; set **1024** for tiny UI text): `IMAGE_MIN_TOKENS=1024 systemctl --user restart qwen-llm.service`

## Not enabled (needs extra models)

- **MTP / speculative decoding** (`--spec-draft-model`) — Qwen 9B often **+25–37%** decode with a draft GGUF; you do not have a draft model in `models/` yet.

## Quick bench

```bash
/home/knight/llm/bin/llama-bench -m /home/knight/llm/models/Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf \
  -ngl 99 -fa on -ctk q8_0 -ctv q8_0 -p 512 -n 128 2>/dev/null || true
```

## Deploy extension after edits

```bash
/home/knight/llm/install-ide-extension.sh
# Then: Developer → Reload Window → Local AI → Chat
```

See also **`PROD-READINESS.md`** for the full capability ↔ UI matrix.

**Model switch:** active GGUF + mmproj live in **`~/llm/local-ai-models.json`**; change in IDE **Settings → Local model & server** or edit that file, then `systemctl --user restart qwen-llm.service`.