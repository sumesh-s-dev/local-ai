# Local AI

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Local **agent sidebar** for Cursor / VS Code — **TypeScript** extension + **React 19 (TSX, Vite 7, Tailwind 4)** and **llama.cpp** on your machine.

Developers: see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).  
Contributions: see [CONTRIBUTING.md](CONTRIBUTING.md) — owner pushes to `main`; others use PR + owner approval.

https://github.com/sumesh-s-dev/local-ai

![Agent + file edit](docs/screenshots/02-agent-file-edit.png)

## Screenshots

| New chat | Agent + edit |
|:---:|:---:|
| ![Idle](docs/screenshots/01-chat-idle.png) | ![Edit](docs/screenshots/02-agent-file-edit.png) |

| Setup | Models (live API) |
|:---:|:---:|
| ![Setup](docs/screenshots/03-settings-setup.png) | ![Models](docs/screenshots/04-settings-models.png) |

| Running + queue | Context |
|:---:|:---:|
| ![Running](docs/screenshots/05-agent-running-queue.png) | ![Context](docs/screenshots/06-context-meter.png) |

## Install

**Linux / macOS**

```bash
git clone https://github.com/sumesh-s-dev/local-ai.git
cd local-ai
cp local-ai-models.example.json local-ai-models.json
bash setup-local-ai.sh   # builds TS + installs extension
```

Re-install after pulling changes: `bash install-ide-extension.sh` (runs `npm run build`).

**Windows (PowerShell)**

```powershell
git clone https://github.com/sumesh-s-dev/local-ai.git
cd local-ai
Copy-Item local-ai-models.example.json local-ai-models.json
.\setup-local-ai.ps1
.\install-ide-extension.ps1
```

Put `llama-server` (or `llama-server.exe`) in `bin/`, add `.gguf` files under `models/`, then start the server:

| Platform | Start / stop |
|----------|----------------|
| Any | `node server-control.js on` · `off` · `status` · `restart` |
| Linux (optional) | `qwen-toggle` or user `qwen-llm.service` when present |
| Linux / macOS | `./run_server.sh` |
| Windows | `.\run_server.ps1` |

Reload the editor window, then open **Local AI**. The extension finds your repo via `%LOCALAPPDATA%\local-ai\llm-root` (Windows) or `~/.config/local-ai/llm-root` (Linux/macOS), or set `LLM_ROOT`.

On Windows without a GPU build, server defaults use CPU (`-ngl 0`); use a CUDA/Vulkan build in `bin/` if you have one.

Optional mic: `pip install -r requirements-stt.txt` (Python + ffmpeg).

## What’s in the repo

| Part | Stack |
|------|--------|
| `ide-extension/src/` | Extension host (TypeScript → `out/`) |
| `ide-extension/webview-ui/src/` | React 19 TSX + Vite + Tailwind |
| `ts/` | Server/config scripts (compile to root `.js`) |
| `run_server.sh`, `run_server.ps1` | Optional shell wrappers |

No Rust, no separate HTML app — UI is React TSX only (`index.html` is the standard Vite bootstrap). Assistant text uses React markdown (`MarkdownContent`), not `innerHTML`.

Regenerate screenshots: `cd ide-extension/webview-ui && npm run dev` then `npm run screenshots`.

MIT