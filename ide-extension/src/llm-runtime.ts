/** Resolve ~/llm (or LLM_ROOT) and shared paths for the extension. */
const fs = require('fs');
const path = require('path');
const os = require('os');

function readLlmRootMarker(markerPath) {
  try {
    const p = fs.readFileSync(markerPath, 'utf8').trim();
    if (p && fs.existsSync(path.join(p, 'model-config.js'))) return path.resolve(p);
  } catch {}
  return null;
}

function resolveLlmRoot() {
  if (process.env.LLM_ROOT) return path.resolve(process.env.LLM_ROOT);
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const fromWin = readLlmRootMarker(path.join(process.env.LOCALAPPDATA, 'local-ai', 'llm-root'));
    if (fromWin) return fromWin;
  }
  const fromUnix = readLlmRootMarker(path.join(os.homedir(), '.config', 'local-ai', 'llm-root'));
  if (fromUnix) return fromUnix;
  const candidates = [
    path.join(os.homedir(), 'llm'),
    path.resolve(path.join(__dirname, '..', '..')),
    path.resolve(path.join(__dirname, '..')),
  ];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'run_server.sh')) || fs.existsSync(path.join(c, 'model-config.js'))) {
      return c;
    }
  }
  return path.join(os.homedir(), 'llm');
}

let _mc;
function mc() {
  if (!_mc) {
    const root = resolveLlmRoot();
    _mc = require(path.join(root, 'model-config.js'));
  }
  return _mc;
}

function paths() {
  const root = resolveLlmRoot();
  return {
    root,
    models: path.join(root, 'models'),
    chats: path.join(root, 'chat-sessions.json'),
    settings: path.join(root, 'chat-settings.json'),
    perms: path.join(root, 'local-ai-permissions.json'),
    runLog: path.join(root, 'local-ai-run.log'),
    toggle: path.join(root, 'qwen-toggle'),
    sttPy: path.join(root, 'stt_worker.py'),
    wa: path.join(root, 'whatsapp-contacts.json'),
    ideCtx: path.join(root, 'ide-context.json'),
  };
}

function apiUrl() {
  try {
    const port = mc().loadModelConfig().server?.port || 8081;
    return `http://127.0.0.1:${port}`;
  } catch {
    return 'http://127.0.0.1:8081';
  }
}

function writeLlmRootMarkers(root) {
  const line = `${root}\n`;
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const dir = path.join(base, 'local-ai');
    fs.mkdirSync(dir, { recursive: true });
    try {
      fs.writeFileSync(path.join(dir, 'llm-root'), line, 'utf8');
    } catch {}
  }
  const unixDir = path.join(os.homedir(), '.config', 'local-ai');
  fs.mkdirSync(unixDir, { recursive: true });
  try {
    fs.writeFileSync(path.join(unixDir, 'llm-root'), line, 'utf8');
  } catch {}
}

function ensureLayout() {
  const p = paths();
  fs.mkdirSync(p.models, { recursive: true });
  writeLlmRootMarkers(p.root);
  try {
    mc().ensureCatalogFile();
  } catch {}
  mc().loadModelConfig();
  return p;
}

function apiParts() {
  const u = new URL(apiUrl());
  return {
    host: u.hostname || '127.0.0.1',
    port: Number(u.port) || (u.protocol === 'https:' ? 443 : 8081),
  };
}

module.exports = { resolveLlmRoot, mc, paths, apiUrl, apiParts, ensureLayout };
export {};
