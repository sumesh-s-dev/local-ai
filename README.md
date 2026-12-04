# Local AI

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Author S Sumesh](https://img.shields.io/badge/author-S%20Sumesh-007fd4)](https://github.com/sumesh-s-dev)
[![Publisher sumesh-s-dev](https://img.shields.io/badge/publisher-sumesh--s--dev-333)](https://github.com/sumesh-s-dev)

**Local agent sidebar** for **Cursor, VS Code, VSCodium, Windsurf**, and other VS Code–compatible editors — **TypeScript** + **React 19 (TSX)** + **llama.cpp** on your machine.

| | |
|---|---|
| **Author** | [**S Sumesh**](https://github.com/sumesh-s-dev) |
| **Publisher** | `sumesh-s-dev` |
| **Repository** | [github.com/sumesh-s-dev/local-ai](https://github.com/sumesh-s-dev/local-ai) |
| **VS Marketplace** | [Install `sumesh-s-dev.qwen-llm-toggle`](https://marketplace.visualstudio.com/items?itemName=sumesh-s-dev.qwen-llm-toggle) · [Publish guide](docs/PUBLISH.md) |
| **Privacy** | No telemetry — 100% local |
| **Full details** | [docs/OVERVIEW.md](docs/OVERVIEW.md) · [docs/INSTALL.md](docs/INSTALL.md) |

<p align="center">
  <img src="docs/screenshots/02-agent-file-edit.png" alt="Local AI agent editing a file" width="420" />
</p>

## Highlights

- **Agent + tools** — read/search/edit/run shell/fetch; approve risky tools before they run  
- **Review file changes** — diff strip above composer, per-file **Review**, Command Palette + Git toolbar  
- **Models UI** — live API, catalog, download, switch model, restart server  
- **Context meter** — see token use; compact chat when full  
- **Multi-IDE install** — one script detects Cursor, VS Code, VSCodium, Windsurf, …  
- **Windows + Linux + macOS** — `server-control.js`, CPU/GPU llama-server in `bin/`

## Quick start

**Linux / macOS**

```bash
git clone https://github.com/sumesh-s-dev/local-ai.git
cd local-ai
cp local-ai-models.example.json local-ai-models.json
bash setup-local-ai.sh
node server-control.js on
```

**Windows (PowerShell):** `git clone` → `Copy-Item local-ai-models.example.json local-ai-models.json` → `.\setup-local-ai.ps1` → `node server-control.js on`

Then **Reload Window** → activity bar **Local AI** → **Settings** → server **ON** → choose a model.

Put `llama-server` in `bin/` and `.gguf` files in `models/`. Step-by-step: **[docs/INSTALL.md](docs/INSTALL.md)**.

## Screenshots

| New chat | Agent + file edit |
|:---:|:---:|
| ![Idle chat](docs/screenshots/01-chat-idle.png) | ![Agent edit](docs/screenshots/02-agent-file-edit.png) |

| Setup | Models (live API) |
|:---:|:---:|
| ![Setup](docs/screenshots/03-settings-setup.png) | ![Models](docs/screenshots/04-settings-models.png) |

| Running + queue | Context meter |
|:---:|:---:|
| ![Running](docs/screenshots/05-agent-running-queue.png) | ![Context](docs/screenshots/06-context-meter.png) |

| Review file changes |
|:---:|
| ![Review](docs/screenshots/07-review-file-changes.png) |

## Commands (Command Palette)

| Command | Action |
|---------|--------|
| `Local AI: Open Chat` | Focus sidebar agent |
| `Local AI: Review Agent File Changes` | Diff before ↔ after |
| `Local AI: Generate Commit Message` | Git SCM helper |
| `Local AI: Toggle model ON/OFF` | Status bar / server |
| `Local AI: Explain Selection` / `Fix Selection` | Editor context menu |

## Repository layout

| Path | Purpose |
|------|---------|
| `ide-extension/` | VS Code extension + React webview |
| `ts/` | TypeScript sources for `model-config.js` / `server-control.js` |
| `docs/screenshots/` | README & social images |
| `scripts/extension-targets.mjs` | Find IDE extension folders |

## Docs

| Doc | |
|-----|--|
| [docs/INSTALL.md](docs/INSTALL.md) | Install, update, review, troubleshoot |
| [docs/OVERVIEW.md](docs/OVERVIEW.md) | Feature list & identity |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Build from source |
| [CONTRIBUTING.md](CONTRIBUTING.md) | PRs (owner can push to `main` directly) |

## Regenerate screenshots

```bash
cd ide-extension/webview-ui
npm run dev
# second terminal:
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/google-chrome-stable npm run screenshots
```

## Credits

Created and maintained by **[S Sumesh](https://github.com/sumesh-s-dev)**.

MIT © 2027 [sumesh-s-dev](https://github.com/sumesh-s-dev)