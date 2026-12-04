# Local AI

[![Public](https://img.shields.io/github/repo-visibility/sumesh-s-dev/local-ai)](https://github.com/sumesh-s-dev/local-ai)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Local agent sidebar** for Cursor / VS Code — chat, tools, file edits, **llama.cpp** on your machine.

**Demo:** [sumesh-s-dev.github.io/local-ai](https://sumesh-s-dev.github.io/local-ai/) · **Source:** [github.com/sumesh-s-dev/local-ai](https://github.com/sumesh-s-dev/local-ai)

![Agent chat with file edit](docs/screenshots/02-agent-file-edit.png)

## Screenshots

| New chat | Agent + file edit |
|:---:|:---:|
| ![Idle](docs/screenshots/01-chat-idle.png) | ![Edit](docs/screenshots/02-agent-file-edit.png) |

| Setup (this PC) | Models (live API) |
|:---:|:---:|
| ![Setup](docs/screenshots/03-settings-setup.png) | ![Models](docs/screenshots/04-settings-models.png) |

| Running + queue | Context meter |
|:---:|:---:|
| ![Running](docs/screenshots/05-agent-running-queue.png) | ![Context](docs/screenshots/06-context-meter.png) |

## Quick start

```bash
git clone https://github.com/sumesh-s-dev/local-ai.git
cd local-ai
cp local-ai-models.example.json local-ai-models.json
bash setup-local-ai.sh
# Put .gguf files in models/ · start llama-server (run_server.sh / systemd)
bash install-ide-extension.sh
```

Reload the editor → **Local AI** sidebar → **Settings → Setup** → server on → **Models** → pick a model.

## Requirements

- Linux, **Node 20+**, **llama.cpp** server (default `http://127.0.0.1:8081`)
- GGUF weights in `models/` (not in git)

## Repo layout

| Path | What |
|------|------|
| `ide-extension/` | Extension + React webview |
| `model-config.js` | Paths & server config |
| `model-catalog.json` | Download presets (editable) |
| `run_server.sh` | Start llama-server |
| `setup-local-ai.sh` / `install-ide-extension.sh` | Install |

Regenerate UI screenshots (optional): `cd ide-extension/webview-ui && npm run dev` (terminal 1), then `npm run screenshots` (terminal 2).

## License

MIT