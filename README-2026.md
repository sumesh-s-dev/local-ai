# Local AI 2026 Edition

Private Qwen 3.5 9B on your PC. **IDE-scoped**: whichever folder(s) you have open in Cursor, VS Code, or Antigravity become the workspace root (`~/llm/ide-context.json`).

## One command

```bash
~/llm/bin/local-ai start    # turn on server + open native chat
~/llm/bin/local-ai status
~/llm/bin/local-ai stop
```

## Three parts

| Part | What |
|------|------|
| `qwen-llm.service` | Brain (llama-server :8081) |
| **Chat webview** | Modern UI **inside the IDE** sidebar (default) |
| `local-ai-app` | Optional Rust desktop window |
| IDE extension | Workspace context + streaming (JS is required by VS Code/Cursor APIs) |

## IDE

**Reload Window** → activity bar **Local AI** → **Chat** tab.

Rust is only for optional desktop app + fast STT — not the main chat UI anymore.

## Permissions

`~/llm/local-ai-permissions.json` or **Permissions** in the native app.

## Build

```bash
~/llm/build-native.sh
```