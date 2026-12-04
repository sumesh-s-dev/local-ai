# Local AI 2027 Edition

**Publisher:** [sumesh-s-dev](https://github.com/sumesh-s-dev) · **Author:** [S Sumesh](https://github.com/sumesh-s-dev)

Sidebar **agent** for Cursor, VS Code, VSCodium, Windsurf, and other VS Code–compatible editors. Talks to **llama.cpp** on your machine. **No telemetry.**

Repository: [github.com/sumesh-s-dev/local-ai](https://github.com/sumesh-s-dev/local-ai)

## Highlights

- **Agent + tools** — read, search, edit/write files, terminal, fetch; approve risky tools before they run
- **Review file changes** — strip above the composer, per-file diff, Command Palette + Git toolbar
- **Models** — live API, catalog download, switch model, restart server
- **Context meter** — token breakdown (system / tools / chat)
- **Selection helpers** — Explain / Fix selection and fix diagnostics from the editor menu

## Setup

1. Clone [local-ai](https://github.com/sumesh-s-dev/local-ai), run `setup-local-ai` and `node server-control.js on`
2. Put `llama-server` in repo `bin/` and `.gguf` models in `models/`
3. Activity bar → **Local AI** → **Settings** → server **ON** → pick a model

Full steps: [docs/INSTALL.md](https://github.com/sumesh-s-dev/local-ai/blob/main/docs/INSTALL.md)

## Screenshots

![Agent + file edit](media/screenshots/02-agent-file-edit.png)

| Chat | Models |
|:---:|:---:|
| ![](media/screenshots/01-chat-idle.png) | ![](media/screenshots/04-settings-models.png) |

| Running | Review changes |
|:---:|:---:|
| ![](media/screenshots/05-agent-running-queue.png) | ![](media/screenshots/07-review-file-changes.png) |

## Commands

| Command | What it does |
|---------|----------------|
| `Local AI: Open Chat` | Focus the sidebar |
| `Local AI: Review Agent File Changes` | Before ↔ after diff for agent edits |
| `Local AI: Generate Commit Message` | Git SCM helper |
| `Toggle model ON/OFF` | Status bar / server |
| `Local AI: Explain Selection` / `Fix Selection` | Editor context menu |

## Activation

Activates on **`onStartupFinished`** and when you open the **Local AI** sidebar view (`localAi.chatView`).

## License

MIT © [sumesh-s-dev](https://github.com/sumesh-s-dev)