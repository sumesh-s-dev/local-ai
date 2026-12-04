# Local AI — full overview

**Creator:** [S Sumesh](https://github.com/sumesh-s-dev) (`sumesh-s-dev`)  
**Repository:** [github.com/sumesh-s-dev/local-ai](https://github.com/sumesh-s-dev/local-ai)  
**License:** MIT  
**Privacy:** No usage telemetry — everything runs on your machine.

## What it is

A **sidebar agent** for VS Code–compatible editors (Cursor, VS Code, VSCodium, Windsurf, Antigravity, …) that talks to **llama.cpp** on `localhost`. One TypeScript extension + React TSX webview; models stay in `models/` on disk.

## Features

| Area | Details |
|------|---------|
| **Chat & agent** | Multi-turn agent, tool loop, queued messages while running, `/compact`, `/clear`, slash commands |
| **Context meter** | Token breakdown (system / tools / conversation), click for popup |
| **Models** | Live `/v1/models`, disk scan, catalog URL, download `.gguf`, switch + restart server |
| **NVIDIA NIM** | [build.nvidia.com](https://build.nvidia.com/models) catalog, RAM/GPU-fit ranking, usage stats, optional cloud backend |
| **Setup** | Guided settings, server tuning, permissions modules |
| **File edits** | Agent `edit_file` / `write_file`, inline diff in chat, **Review** opens editor before↔after diff |
| **Review** | Composer file strip, command palette, SCM toolbar, tool **Approve / Reject** |
| **IDE** | Workspace tools, diagnostics, git diff, terminal, open files |
| **Vision** | Image attach when mmproj is configured |
| **Voice** | Optional Python STT worker |
| **Cross-platform** | Linux, macOS, Windows — `server-control.js`, `setup-local-ai` scripts |

## Extension identity

| Field | Value |
|-------|--------|
| Display name | Local AI 2027 Edition |
| Publisher | **sumesh-s-dev** |
| Author | **S Sumesh** |
| ID | `sumesh-s-dev.qwen-llm-toggle` |

## Screenshots

All live UI captures are in [docs/screenshots/](screenshots/) (regenerate with `npm run screenshots` in `ide-extension/webview-ui`).

## Documentation map

| Document | Contents |
|----------|----------|
| [INSTALL.md](INSTALL.md) | Clone, setup, all IDEs, server, review, troubleshooting |
| [DEVELOPMENT.md](DEVELOPMENT.md) | TypeScript build, repo layout |
| [OVERVIEW.md](OVERVIEW.md) | This file |
| [../CONTRIBUTING.md](../CONTRIBUTING.md) | Owner direct push; others PR + approval |
| [../README.md](../README.md) | GitHub landing page |

## Stack

- Extension: TypeScript → `ide-extension/out/`
- Webview: React 19, Vite 7, Tailwind 4, TSX
- Server: `model-config.js`, `server-control.js` (from `ts/`)
- Inference: llama-server (you provide binary + GGUF)