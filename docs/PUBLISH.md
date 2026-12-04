# Publish Local AI to extension marketplaces

Extension id: **`sumesh-s-dev.qwen-llm-toggle`** · package folder: `ide-extension/`

## One-time: Visual Studio Marketplace

1. Sign in: [Visual Studio Marketplace — Manage publishers](https://marketplace.visualstudio.com/manage).
2. **Create publisher** (if needed): ID **`sumesh-s-dev`**, display name e.g. **S Sumesh**.
3. Choose **one** auth path:

### A — Trusted Publishing (recommended, no long-lived PAT)

1. Publisher → **Trusted Publishing** → **Create**.
2. **Repository owner:** `sumesh-s-dev`
3. **Repository:** `local-ai`
4. **Workflow:** `publish-extension.yml`
5. **Environment:** leave empty unless you use a GitHub environment.
6. Push this repo; run **Actions → Publish extension → Run workflow**.

### B — Personal Access Token (local or CI secret)

1. [Azure DevOps](https://dev.azure.com) → User settings → **Personal access tokens** → **New token**.
2. Scope: **Custom defined** → **Marketplace** → **Manage** (publish).
3. Either:
   - **Local:** `export VSCE_PAT='your-token'` then from repo root:
     ```bash
     npm run publish:extension
     ```
   - **GitHub:** Repo **Settings → Secrets → Actions** → `VSCE_PAT` = token. Workflow uses it when set.

## One-time: Open VSX (VSCodium, etc.)

1. [open-vsx.org](https://open-vsx.org) → sign in → create namespace **`sumesh-s-dev`**.
2. Profile → **Access tokens** → create token.
3. GitHub repo secret **`OVSX_PAT`** = that token (workflow publishes after VSIX build).

## Every release

1. Bump **`ide-extension/package.json`** `version` and add **`ide-extension/CHANGELOG.md`** entry.
2. From repo root:
   ```bash
   npm run build
   npm run package:extension   # optional smoke test → ide-extension/*.vsix
   ```
3. Publish:
   - **CI:** `git tag ext-v2026.4.6 && git push origin ext-v2026.4.6`  
     or **workflow_dispatch** on **Publish extension**.
   - **Local:** `npm run publish:extension` (requires `VSCE_PAT`).

## After publish

- Marketplace: `https://marketplace.visualstudio.com/items?itemName=sumesh-s-dev.qwen-llm-toggle`
- Install: `code --install-extension sumesh-s-dev.qwen-llm-toggle` (Cursor: same id in Extensions search).

**Note:** The VSIX contains only the IDE extension + webview. Users still clone [local-ai](https://github.com/sumesh-s-dev/local-ai) for `llama-server`, models, and `server-control.js` (see [INSTALL.md](INSTALL.md)).