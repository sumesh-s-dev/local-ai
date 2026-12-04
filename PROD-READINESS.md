# Local AI — prod readiness audit (end-to-end)

Verified stack: **Qwen 3.5 9B Q4_K_M + mmproj BF16**, Vulkan llama-server **24 576 ctx**, **1 slot**, `cache_prompt: true`, **React/Tailwind** sidebar agent.

## Server ↔ model (live)

| Item | Expected | Source |
|------|-----------|--------|
| Context window | `meta.n_ctx` = **24576** | `GET /v1/models` → `data[0].meta.n_ctx` |
| Multimodal | `architecture.input_modalities`: text, image, video | Same endpoint |
| Vision in IDE | Images as `image_url` on **latest user turn only** | `squashImagesForApi` in `agent-provider.js` |
| JPEG attach | ~1280px in webview | `compressImage()` in `App.jsx` |
| Thinking | Fast = off; Medium/Max = on | `effortParams` + `chat_template_kwargs.enable_thinking` |
| Prefill tuning | `-b 512 -ub 256`, `q8_0` KV | `run_server.sh` |
| OOM fallback | `MMPROJ_ON_GPU=0` | `PERFORMANCE.md` |

## Extension (IDE)

| Feature | Status |
|---------|--------|
| Agent tools + permissions file | `tools.js` + `local-ai-permissions.json` |
| Session toggles (read/write/run/approve) | Settings drawer → `saveSettings` |
| Vision gate | Blocks send if module off or model not multimodal |
| Tool output budget by effort | fast 5k / medium 8k / max 12k chars |
| Chat persistence | `~/llm/chat-sessions.json` (images truncated on disk) |
| STT | Python `stt_worker.py` only (no Rust path) |
| Workspace scope | `ide-context.js` + label in UI |
| No auto-grant all perms on load | Removed `_ensureFullPermissions` |

## UI (React + Tailwind)

| Feature | Status |
|---------|--------|
| Undo/Redo | Buttons + Ctrl+Z / Ctrl+Y |
| Queue while busy | Queued sends after `agentDone` |
| Paste image | Clipboard → attach (if vision on) |
| PDF/text attach | `extractPdf` / file read |
| Mic | MediaRecorder + `transcribeBlob` |
| `/clear` `/compact` | Slash in composer |
| Context % | Estimated from stream token stats |

## Not in product (documented)

- **MTP / draft model** — needs second GGUF in `models/` (`PERFORMANCE.md`)
- **Video uploads** — server lists `video` modality; UI does not send video yet
- **Background microtasks** — paused in sidebar mode

## Deploy checklist

```bash
systemctl --user status qwen-llm.service   # active
curl -s http://127.0.0.1:8081/v1/models | jq '.data[0].meta.n_ctx'
/home/knight/llm/install-ide-extension.sh   # builds webview-ui
# IDE: Developer → Reload Window → Local AI → Chat
```

## Reddit / tuning references

See **`~/llm/PERFORMANCE.md`** (LocalLLaMA, llama.cpp batches, image-min-tokens, single `np=1` for vision VRAM).