# Development

Local AI is **TypeScript end-to-end**: extension host code, repo scripts, and the React sidebar webview.

## Layout

| Path | Role |
|------|------|
| `ide-extension/src/` | Extension host (compiles to `ide-extension/out/`) |
| `ide-extension/webview-ui/src/` | React 19 sidebar (TSX modules under `components/`, `lib/`, `icons/`) |
| `ide-extension/webview-ui/index.html` | Vite entry shell only (not app UI) |
| `ts/` | `model-config` + `server-control` sources → `build/llm-scripts/*.js` copied to repo root |
| `model-config.js`, `server-control.js` | **Build outputs** — edit `ts/` then `npm run build:root` |

## Commands (repo root)

```bash
npm install
npm run build          # root scripts + extension + webview
npm run build:root     # only model-config.js & server-control.js
npm run build:extension
npm run build:webview
```

Extension only:

```bash
cd ide-extension && npm run compile   # tsc → out/
cd ide-extension/webview-ui && npm run dev
```

## Install into Cursor / VS Code

```bash
bash install-ide-extension.sh      # Linux/macOS
# or
.\install-ide-extension.ps1        # Windows
```

Reload the editor window after install.

## Screenshots (dev UI)

```bash
cd ide-extension/webview-ui
npm run dev
# other terminal:
npm run screenshots
```

Uses system Chrome when `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` is set.

## Requirements

- Node 20+
- Python 3 + ffmpeg (optional STT mic)
- `bin/llama-server` or `llama-server.exe` (not in git)