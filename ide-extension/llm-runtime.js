/** Resolve ~/llm (or LLM_ROOT) and shared paths for the extension. */
const fs = require('fs');
const path = require('path');
const os = require('os');

function resolveLlmRoot() {
  if (process.env.LLM_ROOT) return path.resolve(process.env.LLM_ROOT);
  const marker = path.join(os.homedir(), '.config', 'local-ai', 'llm-root');
  try {
    const p = fs.readFileSync(marker, 'utf8').trim();
    if (p && fs.existsSync(path.join(p, 'run_server.sh'))) return path.resolve(p);
  } catch {}
  const candidates = [
    path.join(os.homedir(), 'llm'),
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
    microtasks: path.join(root, 'microtasks.json'),
    runLog: path.join(root, 'local-ai-run.log'),
    toggle: path.join(root, 'qwen-toggle'),
    sttRust: path.join(root, 'bin', 'local-ai-stt'),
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

function ensureLayout() {
  const p = paths();
  fs.mkdirSync(p.models, { recursive: true });
  fs.mkdirSync(path.dirname(path.join(os.homedir(), '.config', 'local-ai', 'llm-root')), {
    recursive: true,
  });
  try {
    fs.writeFileSync(path.join(os.homedir(), '.config', 'local-ai', 'llm-root'), `${p.root}\n`, 'utf8');
  } catch {}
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