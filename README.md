# Local AI

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Local **agent sidebar** for Cursor / VS Code — one stack: **Node extension + React 19 (Vite 7, Tailwind 4)** and **llama.cpp** on your machine.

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

```bash
git clone https://github.com/sumesh-s-dev/local-ai.git
cd local-ai
cp local-ai-models.example.json local-ai-models.json
bash setup-local-ai.sh
bash install-ide-extension.sh
```

Put `.gguf` files in `models/`, start **llama-server** (`run_server.sh` or your systemd unit), reload the editor, open **Local AI**.

Optional mic: `pip install -r requirements-stt.txt` (Python + ffmpeg).

## What’s in the repo

| Part | Stack |
|------|--------|
| `ide-extension/` | VS Code/Cursor extension (Node) |
| `ide-extension/webview-ui/` | React 19 + Vite + Tailwind |
| `model-config.js`, `run_server.sh`, `qwen-toggle` | llama.cpp wiring |

No Rust, no separate HTML app — UI is the webview build only.

Regenerate screenshots: `cd ide-extension/webview-ui && npm run dev` then `npm run screenshots`.

MIT