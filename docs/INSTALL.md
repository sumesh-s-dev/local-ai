# Install Local AI (all IDEs)

**Author:** [S Sumesh](https://github.com/sumesh-s-dev) · **Repo:** [sumesh-s-dev/local-ai](https://github.com/sumesh-s-dev/local-ai)

Works in any **VS Code–compatible** editor with a sidebar extensions folder, including:

| IDE | Extensions folder (auto-detected) |
|-----|-----------------------------------|
| **Cursor** | `~/.cursor/extensions` |
| **VS Code** | `~/.vscode/extensions` |
| **VSCodium** | `~/.vscode-oss/extensions` |
| **Windsurf** | `~/.windsurf/extensions` (when present) |
| **Antigravity IDE** | `~/.antigravity-ide/extensions` |
| **Windows** | `%APPDATA%\Cursor\User\extensions`, `%APPDATA%\Code\User\extensions`, … |

The install script builds once and copies into **every** detected folder.

**VS Marketplace / Open VSX:** install **`sumesh-s-dev.qwen-llm-toggle`** from Extensions search (Cursor, VS Code, VSCodium). You still need this **git repo** for `llama-server`, models, and `setup-local-ai` — see below. Publishing: [PUBLISH.md](PUBLISH.md).

---

## Requirements

- **Node.js 20+** and `npm`
- **Git**
- **llama-server** binary in `bin/` (download [llama.cpp](https://github.com/ggerganov/llama.cpp) release for your OS/GPU)
- At least one **`.gguf`** model in `models/`

Optional: Python 3 + `pip install -r requirements-stt.txt` for microphone STT.

Optional: **NVIDIA NIM** cloud models — free API key at [build.nvidia.com/settings](https://build.nvidia.com/settings). In the sidebar → **Settings** → **Models**, choose **NVIDIA NIM cloud**, save the key, pick a model (or **Apply best fit for this PC**).

---

## Linux / macOS — one command

```bash
git clone https://github.com/sumesh-s-dev/local-ai.git
cd local-ai
cp local-ai-models.example.json local-ai-models.json
bash setup-local-ai.sh
```

Then in your editor:

1. **Reload Window** (Command Palette → “Developer: Reload Window”).
2. Activity bar → **Local AI** (sparkle icon).
3. **Settings** (gear) → turn server **on** → pick or download a model.

---

## Windows — PowerShell

```powershell
git clone https://github.com/sumesh-s-dev/local-ai.git
cd local-ai
Copy-Item local-ai-models.example.json local-ai-models.json
.\setup-local-ai.ps1
```

Reload Window → **Local AI** sidebar.

---

## Start / stop llama-server

```bash
node server-control.js on      # start
node server-control.js status
node server-control.js off
```

Windows: same with `node server-control.js on` from the repo folder.

Put `llama-server.exe` in `bin\`. CPU-only Windows builds: use `-ngl 0` defaults in settings (automatic).

---

## Update after `git pull`

```bash
bash install-ide-extension.sh    # Linux / macOS
# or
.\install-ide-extension.ps1        # Windows
```

Reload Window.

---

## Where config lives

| What | Path |
|------|------|
| LLM repo root pointer | `~/.config/local-ai/llm-root` (Linux/macOS) or `%LOCALAPPDATA%\local-ai\llm-root` (Windows) |
| Models | `<repo>/models/` |
| Model + server settings | `<repo>/local-ai-models.json` |
| Chats | `<repo>/chat-sessions.json` |

Override with env: `LLM_ROOT=/path/to/local-ai`.

---

## Extension identity

| Field | Value |
|-------|--------|
| Publisher | **sumesh-s-dev** |
| Author | **S Sumesh** |
| Name in Extensions list | **Local AI 2027 Edition** |

If you see an old copy published as `local`, disable it and keep the **sumesh-s-dev** entry.

---

## Review agent file edits

After the agent edits files:

- **Composer strip** (above the message box) — click a file or **Review** / **Review…** (pick from list).
- **In chat** — each file-edit card has **Review** (opens **before ↔ after** diff in the editor).
- **Command Palette** — `Local AI: Review Agent File Changes`.
- **Source Control** toolbar — diff icon when Git view is open.
- **Sidebar title** — review icon on the Local AI panel header.

**Review before running** — when a tool needs permission, use **Approve** / **Reject** in the chat feed.

---

## Troubleshooting

- **Sidebar empty** — run `npm run build` in repo root, then `install-ide-extension.sh`, reload.
- **Server offline** — `node server-control.js on`; check `bin/llama-server` and a model in `models/`.
- **Wrong repo path** — re-run `setup-local-ai.sh` or set `LLM_ROOT`.