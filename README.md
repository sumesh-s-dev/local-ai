# Local AI

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Author S Sumesh](https://img.shields.io/badge/author-S%20Sumesh-007fd4)](https://github.com/sumesh-s-dev)

Local **agent sidebar** for **Cursor, VS Code, VSCodium, Windsurf**, and other VS Code–compatible editors — **TypeScript** + **React 19 (TSX)** + **llama.cpp** on your machine.

**Author:** [S Sumesh](https://github.com/sumesh-s-dev) · **Publisher:** `sumesh-s-dev` · **Repo:** [github.com/sumesh-s-dev/local-ai](https://github.com/sumesh-s-dev/local-ai)

👉 **Setup (all platforms & IDEs):** [docs/INSTALL.md](docs/INSTALL.md)

![Agent + file edit](docs/screenshots/02-agent-file-edit.png)

## Quick start

```bash
git clone https://github.com/sumesh-s-dev/local-ai.git
cd local-ai
cp local-ai-models.example.json local-ai-models.json
bash setup-local-ai.sh          # Linux / macOS
```

Windows: `.\setup-local-ai.ps1` — see [docs/INSTALL.md](docs/INSTALL.md).

Then **Reload Window** → activity bar **Local AI** → Settings → server **on** → pick a model.

```bash
node server-control.js on       # start llama-server
```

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

## Docs

| Doc | Purpose |
|-----|---------|
| [docs/INSTALL.md](docs/INSTALL.md) | **Install & update** — all IDEs, Windows/Linux |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Build from source, TypeScript layout |
| [CONTRIBUTING.md](CONTRIBUTING.md) | PR workflow |

## What’s in the repo

| Part | Stack |
|------|--------|
| `ide-extension/src/` | Extension (TypeScript → `out/`) |
| `ide-extension/webview-ui/src/` | React 19 TSX sidebar |
| `ts/` | `model-config` / `server-control` sources |
| `scripts/extension-targets.mjs` | Detect IDE extension folders |

MIT © [S Sumesh](https://github.com/sumesh-s-dev)