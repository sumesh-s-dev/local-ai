# Local AI

![Local AI chat sidebar](docs/screenshots/chat-ui.png)

[![Public](https://img.shields.io/github/repo-visibility/sumesh-s-dev/local-ai)](https://github.com/sumesh-s-dev/local-ai)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Cursor-style **local agent** sidebar for VS Code / Cursor: chat, tools, file edits, and **llama.cpp** on your machine.

**Site:** [sumesh-s-dev.github.io/local-ai](https://sumesh-s-dev.github.io/local-ai/) · **Repo:** [github.com/sumesh-s-dev/local-ai](https://github.com/sumesh-s-dev/local-ai)

## Screenshots

| Chat + agent | Models (live server API) |
|:---:|:---:|
| ![Chat UI](docs/screenshots/chat-ui.png) | ![Models settings](docs/screenshots/models-settings.png) |

![Context usage](docs/screenshots/context-meter.png)

## Quick start

```bash
git clone https://github.com/sumesh-s-dev/local-ai.git ~/llm
cd ~/llm
cp local-ai-models.example.json local-ai-models.json   # if missing
bash setup-local-ai.sh
# Start llama-server (systemd or run_server.sh), then:
bash install-ide-extension.sh
```

In the editor: **Reload Window** → open **Local AI** sidebar → **Settings → Setup** → turn server on → **Models** → pick a `.gguf`.

## What you get

- Sidebar chat (Agent / Ask), queue, `@file`, images/PDF
- Tools: read/search/edit files, shell (with permissions)
- **Models tab:** live `/v1/models` info + disk scan + `model-catalog.json` or remote catalog URL
- Context meter, compact chat, local STT hook (optional Rust binary)

## Requirements

- Linux (Vulkan GPU recommended), **Node 20+**, **llama.cpp** server on `localhost:8081` (configurable)
- GGUF models in `models/` (not in git)

## Layout

| Path | Purpose |
|------|---------|
| `ide-extension/` | VS Code / Cursor extension + React webview |
| `model-config.js` | Paths, server env, catalog helpers |
| `model-catalog.json` | Download presets (edit freely) |
| `setup-local-ai.sh` | One-shot setup |
| `install-ide-extension.sh` | Build webview & install to editor |

## License

MIT — use at your own risk; model weights and prompts are your responsibility.