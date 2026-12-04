# Local AI — file modifications (end-to-end)

## Server (`/home/knight/llm/`)

| File | What changed |
|------|----------------|
| `run_server.sh` | `-b 512 -ub 256`, `-ngl 99`, `--cache-reuse 256`, `-tb`, `--jinja`, `--image-min-tokens`, env overrides (`CTX`, `MMPROJ_ON_GPU`, `CTK`/`CTV`, `IMAGE_MIN_TOKENS`) |
| `install-ide-extension.sh` | Sync `ide-extension/` → Cursor / VS Code / Antigravity |
| `build-stt.sh` | Builds `bin/local-ai-stt` (Rust + whisper.cpp) |
| `crates/local-ai-stt/` | Long-lived native STT worker (stdin paths → stdout text) |
| `stt_core.py` / `stt_worker.py` | Python STT fallback if Rust binary missing |
| `PERFORMANCE.md` | Tuning notes from Reddit + llama.cpp threads |
| `CHANGES-LOCAL-AI.md` | This list |

## Extension source: `/home/knight/llm/ide-extension/`

Copied to `~/.cursor/extensions/local.qwen-llm-toggle-1.0.0/` (and siblings) via install script.

### `extension.js`

- `fetchModelCapabilities()` — reads `/v1/models` (vision, context size)
- `squashImagesForApi()` — images only on latest user turn
- `historyForStorage()` — no giant base64 in saved chat history
- `_ensureFullPermissions()` — auto read/write/run + approve on load
- `_finishStt()` / `transcribeBlob` — webview mic → ffmpeg → **`local-ai-stt` (Rust)** or Python worker
- `transcribeBlob` + improved `micToggle` (pw-record fallback)
- User `uiItems` store `images` for chat preview restore
- Agent loop uses dynamic context trim from model caps
- Tool output cap scales with effort (fast/medium/max); sampling tweaked for fast chat
- **Cursor-style engage UI**: Thinking timer, “Explored / Searching” lines, collapsible activity summary
- **File changes strip** (+/− line counts, Review opens file in editor)
- **Undo / Redo chat** (top bar + Ctrl+Z / Ctrl+Y) — restores prior `uiItems` + history

### `webview.html`

- Image **previews** in composer + user bubbles (`mountUserBubble`)
- `compressImageFile()` before send (~1280px JPEG)
- **Mic** via `MediaRecorder` (fallback to system record)
- **Send** stays "Send"; hint when agent busy; **Stop** clarified
- `buildOutgoingItem()` + **`externalSend`** (Explain/Fix commands)
- `capabilities` updates context meter + empty state
- `attachPreviews` row above chips

### `tools.js`

- Unchanged in this pass (agent tools unchanged)

## Native Rust UI (no HTML)

| Path | Role |
|------|------|
| `crates/local-ai-app` | **egui/wgpu** chat window — streaming, vision attach, cpal mic, in-process STT |
| `crates/local-ai-core` | HTTP SSE client → `llama-server` :8081 |
| `crates/local-ai-stt` | Whisper library + `local-ai-stt` CLI worker |
| `build-native.sh` | Builds `bin/local-ai-app` + `bin/local-ai-stt` |
| `ide-extension/extension.js` | Thin launcher (no webview) |

## Apply

1. `/home/knight/llm/build-native.sh`
2. `systemctl --user restart qwen-llm.service` (if server flags changed)
3. `/home/knight/llm/install-ide-extension.sh`
4. **Reload Window** in Cursor → status bar **Local AI** or command *Open Chat (native)*
5. Or run: `/home/knight/llm/bin/local-ai-app`