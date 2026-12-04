// @ts-nocheck
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const https = require('https');
const { exec, execFile, spawn } = require('child_process');

const { TOOL_DEFS, isMutatingTool, executeTool } = require('./tools');
const { PERMS_FILE, isModuleEnabled, loadPermsRaw } = require('./permissions');
const { writeIdeContext, getPrimaryRoot, getWorkspaceLabel, readIdeContextFile } = require('./ide-context');
const { mc, paths, apiUrl, apiParts, ensureLayout } = require('./llm-runtime');
const { runServerCtl, openUrlInBrowser, pythonBin } = require('./platform');
const nvidiaNim = require('./nvidia-nim');

const P = paths();
const NVIDIA_SECRET = 'localAi.nvidiaApiKey';

function activeModelId() {
  const cfg = mc().loadModelConfig();
  if (cfg.inference?.backend === 'nvidia') {
    return String(cfg.inference.nvidiaModel || 'nvidia/nemotron-3.5-bolt-e4b');
  }
  return mc().getActiveModelPaths().main;
}

function inferenceBackend() {
  return mc().loadModelConfig().inference?.backend === 'nvidia' ? 'nvidia' : 'local';
}
function localUrl() {
  return apiUrl();
}
const CHATS_FILE = P.chats;
const SETTINGS_FILE = P.settings;
/** Append-only trace while the agent is running (rotates at 3MB). */
const RUN_LOG_FILE = P.runLog;
const RUN_LOG_MAX_BYTES = 3 * 1024 * 1024;

function runLogSanitize(value) {
  return String(value ?? '')
    .replace(/\r?\n/g, ' ')
    .trim()
    .slice(0, 4000);
}

function appendRunLog(line) {
  try {
    fs.mkdirSync(path.dirname(RUN_LOG_FILE), { recursive: true });
    if (fs.existsSync(RUN_LOG_FILE)) {
      const st = fs.statSync(RUN_LOG_FILE);
      if (st.size > RUN_LOG_MAX_BYTES) {
        const bak = `${RUN_LOG_FILE}.1`;
        try {
          if (fs.existsSync(bak)) fs.unlinkSync(bak);
        } catch {}
        fs.renameSync(RUN_LOG_FILE, bak);
      }
    }
    fs.appendFileSync(RUN_LOG_FILE, `[${new Date().toISOString()}] ${line}\n`, 'utf8');
  } catch {}
}
const STT_PY = P.sttPy;
function extensionRootDir() {
  return path.basename(__dirname) === 'out' ? path.join(__dirname, '..') : __dirname;
}

function webviewDistDir() {
  const extRoot = extensionRootDir();
  const installed = path.join(extRoot, 'webview-ui');
  const source = path.join(extRoot, 'webview-ui', 'dist');
  if (fs.existsSync(path.join(installed, 'index.html'))) return installed;
  if (fs.existsSync(path.join(source, 'index.html'))) return source;
  return source;
}

function htmlForWebview(webview) {
  const root = webviewDistDir();
  const indexPath = path.join(root, 'index.html');
  if (!fs.existsSync(indexPath)) {
    const buildHint = path.join(extensionRootDir(), 'webview-ui');
    void vscode.window.showErrorMessage(
      `Local AI webview not built. Run: cd ${buildHint} && npm install && npm run build, then install-ide-extension.sh`
    );
    return '<!DOCTYPE html><html><head><meta charset="UTF-8" /></head><body></body></html>';
  }
  let html = fs.readFileSync(indexPath, 'utf8');
  const distUri = webview.asWebviewUri(vscode.Uri.file(root));
  const base = distUri.toString().replace(/\/?$/, '/');
  html = html.replace(/(href|src)="\.\//g, `$1="${base}`);
  return html;
}

function approxTokens(value) {
  if (value == null) return 0;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return Math.ceil(String(text).length / 4);
}

function imagePartTokens(part) {
  const url = part?.image_url?.url || '';
  if (!url.startsWith('data:')) return 1200;
  const b64 = url.split(',')[1] || '';
  return 640 + Math.ceil(b64.length / 5);
}

function messageTokens(m) {
  if (!m) return 0;
  if (Array.isArray(m.content)) {
    let n = 0;
    for (const p of m.content) {
      if (p.type === 'image_url') n += imagePartTokens(p);
      else n += approxTokens(p.text ?? p);
    }
    if (m.tool_calls) n += approxTokens(m.tool_calls);
    return n;
  }
  let n = approxTokens(m.content);
  if (m.tool_calls) n += approxTokens(m.tool_calls);
  return n;
}

function shrinkTextContent(content, maxChars) {
  if (maxChars < 128) maxChars = 128;
  if (typeof content === 'string') {
    if (content.length <= maxChars) return content;
    return `${content.slice(0, maxChars)}\n\n[…truncated for context limit…]`;
  }
  if (!Array.isArray(content)) return content;
  const out = [];
  let left = maxChars;
  for (const p of content) {
    if (p.type === 'image_url') {
      out.push(p);
      continue;
    }
    const t = String(p.text || '');
    if (!t) continue;
    if (t.length <= left) {
      out.push(p);
      left -= t.length;
    } else if (left > 80) {
      out.push({ type: 'text', text: `${t.slice(0, left)}\n\n[…truncated…]` });
      left = 0;
    }
  }
  return out.length ? out : [{ type: 'text', text: '[truncated]' }];
}

/** Clone and shrink messages until estimated tokens <= budget. */
function fitMessagesToTokenBudget(messages, tokenBudget) {
  let msgs = JSON.parse(JSON.stringify(messages || []));
  const sum = () => msgs.reduce((a, m) => a + messageTokens(m), 0);
  let used = sum();

  while (used > tokenBudget && msgs.length > 1) {
    msgs.shift();
    used = sum();
  }

  for (let pass = 0; pass < 8 && used > tokenBudget && msgs.length; pass++) {
    const last = msgs[msgs.length - 1];
    if (Array.isArray(last.content)) {
      const hadImg = last.content.some((p) => p.type === 'image_url');
      if (hadImg) {
        last.content = [
          ...last.content.filter((p) => p.type !== 'image_url'),
          { type: 'text', text: '[image removed — over context limit; attach a smaller image or use fewer images]' },
        ];
        used = sum();
        continue;
      }
    }
    const cur = last.content;
    const chars =
      typeof cur === 'string' ? cur.length : String((cur || []).find((p) => p.type === 'text')?.text || '').length;
    const nextChars = Math.max(256, Math.floor(chars * 0.55));
    last.content = shrinkTextContent(cur, nextChars);
    used = sum();
  }

  return msgs;
}

const DEFAULT_SETTINGS = {
  permissionsGranted: true,
  allowRead: true,
  allowWrite: true,
  allowRun: true,
  temperature: 0.6,
  topP: 0.95,
  maxTokens: 2048,
  effort: 'medium',
  think: true,
  systemPrompt: '',
};

const ENGAGE_KIND = {
  list_files: 'file',
  read_file: 'file',
  open_file: 'file',
  edit_file: 'file',
  write_file: 'file',
  search_code: 'search',
  run_command: 'run',
  fetch_url: 'search',
  get_diagnostics: 'search',
  open_browser: 'run',
  open_whatsapp: 'run',
};

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

function historyForStorage(history) {
  return history.map((m) => {
    if (!Array.isArray(m.content)) return m;
    return {
      ...m,
      content: m.content.map((p) =>
        p.type === 'image_url' ? { type: 'text', text: '[image]' } : p
      ),
    };
  });
}

function squashImagesForApi(history) {
  let lastUser = -1;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role === 'user') {
      lastUser = i;
      break;
    }
  }
  return history.map((m, idx) => {
    if (!Array.isArray(m.content)) return m;
    if (idx !== lastUser) {
      return {
        ...m,
        content: m.content.map((p) =>
          p.type === 'image_url' ? { type: 'text', text: '[image]' } : p
        ),
      };
    }
    const textParts = m.content.filter((p) => p.type === 'text');
    const imgs = m.content.filter((p) => p.type === 'image_url');
    if (!imgs.length) return m;
    return { ...m, content: [...textParts, ...imgs] };
  });
}

/** Sane output cap from settings (disk/UI may send absurd values). */
function effectiveMaxTokens(settings, ep) {
  let n = Number(settings?.maxTokens);
  if (!Number.isFinite(n) || n < 256 || n > 16384) n = ep.max_tokens;
  return Math.min(Math.floor(n), ep.max_tokens);
}

function effortParams(effort, caps) {
  const ctx = caps?.context || 24576;
  if (effort === 'fast') {
    return { max_tokens: Math.min(1536, Math.floor(ctx / 10)), think: false, temp: 0.55, toolOut: 4000 };
  }
  if (effort === 'max') {
    return { max_tokens: Math.min(6144, Math.floor(ctx / 5)), think: true, temp: 0.65, toolOut: 7000 };
  }
  return { max_tokens: Math.min(3072, Math.floor(ctx / 8)), think: true, temp: 0.6, toolOut: 5000 };
}

function sanitizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS, ...(raw || {}) };
  if (!['fast', 'medium', 'max'].includes(s.effort)) s.effort = DEFAULT_SETTINGS.effort;
  s.maxTokens = effectiveMaxTokens(s, effortParams(s.effort, { context: 24576 }));
  const t = Number(s.temperature);
  s.temperature = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : DEFAULT_SETTINGS.temperature;
  const p = Number(s.topP);
  s.topP = Number.isFinite(p) ? Math.min(1, Math.max(0.05, p)) : DEFAULT_SETTINGS.topP;
  s.think = s.effort !== 'fast';
  return s;
}

function uiItemsForStorage(items) {
  return sanitizeUiItemsForDisplay(items || []).map((it) => {
    if (it.kind !== 'user' || !Array.isArray(it.images)) return it;
    return {
      ...it,
      images: it.images.map((url) =>
        typeof url === 'string' && url.startsWith('data:') && url.length > 400
          ? url.slice(0, 120) + '…[stored]'
          : url
      ),
    };
  });
}

function parseServerModelsList(json) {
  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows.map((row) => {
    const id = String(row.id || row.name || '');
    const meta = row.meta || {};
    const arch = row.architecture || {};
    const mods = Array.isArray(arch.input_modalities) ? arch.input_modalities : [];
    const caps = Array.isArray(row.capabilities) ? row.capabilities : [];
    const file = path.basename(id);
    return {
      id,
      file,
      nCtx: Number(meta.n_ctx) || null,
      nCtxTrain: Number(meta.n_ctx_train) || null,
      nParams: Number(meta.n_params) || null,
      sizeBytes: Number(meta.size) || null,
      ftype: meta.ftype || '',
      modalities: mods,
      multimodal: caps.includes('multimodal') || mods.includes('image'),
      capabilities: caps,
    };
  });
}

function parseModelCaps(json) {
  const row = json?.data?.[0] || json?.models?.[0] || {};
  const meta = row.meta || {};
  const arch = row.architecture || {};
  const inputs = arch.input_modalities || [];
  const caps = Array.isArray(row.capabilities) ? row.capabilities : [];
  const multimodal =
    caps.includes('multimodal') || inputs.includes('image') || inputs.includes('video');
  return {
    context: Number(meta.n_ctx) || Number(row.context_length) || 24576,
    contextTrain: Number(meta.n_ctx_train) || null,
    vision: multimodal && inputs.includes('image'),
    video: inputs.includes('video'),
    modalities: inputs,
    modelId: row.id || row.name || activeModelId(),
  };
}

function sessionAllowsTool(name, settings) {
  const read = ['list_files', 'read_file', 'search_code', 'open_file', 'get_diagnostics'];
  const write = ['edit_file', 'write_file'];
  const run = ['run_command', 'open_browser', 'open_whatsapp'];
  if (read.includes(name) && settings.allowRead === false) return 'Session: read/search disabled in Settings.';
  if (write.includes(name) && settings.allowWrite === false) return 'Session: write/edit disabled in Settings.';
  if (run.includes(name) && settings.allowRun === false) return 'Session: run commands disabled in Settings.';
  return null;
}

function looksLikeFileListing(text) {
  const lines = String(text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 6) return false;
  let pathish = 0;
  for (const line of lines.slice(0, 24)) {
    if (line.includes('/') || line.endsWith('/') || /\.[a-z0-9]+$/i.test(line)) pathish++;
  }
  return pathish >= Math.min(6, Math.ceil(lines.length * 0.6));
}

function sanitizeUiItemForDisplay(it) {
  if (!it || it.kind !== 'tool') return it;
  const out = String(it.output || '');
  const args = it.args || {};
  if (looksLikeFileListing(out)) {
    const n = out.split('\n').filter(Boolean).length;
    return {
      ...it,
      output: `Listed ${n} item(s) in ${args.path || '.'}`,
      label: it.label || engageLineFor(it.name || 'list_files', args),
    };
  }
  if (out.length > 280) {
    return {
      ...it,
      output: toolUiSummary(it.name || 'tool', args, out),
      label: it.label || (it.name ? engageLineFor(it.name, args) : undefined),
    };
  }
  if (it.name && !it.label) {
    return { ...it, label: engageLineFor(it.name, args) };
  }
  return it;
}

function sanitizeUiItemsForDisplay(items) {
  return (items || []).map(sanitizeUiItemForDisplay);
}

const FILE_EDIT_MAX_LINES = 48;

function fileEditPreview(name, args, status, output) {
  if (status !== 'ok' || !args?.path) return null;
  if (String(output || '').startsWith('Error:')) return null;
  const path = String(args.path).replace(/\\/g, '/');
  if (name === 'edit_file') {
    const removed = String(args.target ?? '').split('\n');
    const added = String(args.replacement ?? '').split('\n');
    if (!removed.join('').trim() && !added.join('').trim()) return null;
    return {
      path,
      removed: removed.slice(0, FILE_EDIT_MAX_LINES),
      added: added.slice(0, FILE_EDIT_MAX_LINES),
      truncated: removed.length > FILE_EDIT_MAX_LINES || added.length > FILE_EDIT_MAX_LINES,
    };
  }
  if (name === 'write_file') {
    const lines = String(args.content ?? '').split('\n');
    return {
      path,
      removed: [],
      added: lines.slice(0, FILE_EDIT_MAX_LINES),
      truncated: lines.length > FILE_EDIT_MAX_LINES,
      isNew: true,
    };
  }
  return null;
}

function toolUiSummary(name, args, output) {
  const s = String(output || '');
  if (name === 'list_files') {
    const n = s.split('\n').filter(Boolean).length;
    return `Listed ${n} item(s) in ${args?.path || '.'}`;
  }
  if (name === 'search_code') {
    const n = s.split('\n').filter(Boolean).length;
    const q = String(args?.query || '').slice(0, 48);
    return n ? `${n} match(es) for “${q}”` : 'No matches';
  }
  if (name === 'read_file') return `Read ${args?.path || 'file'}`;
  if (name === 'edit_file' || name === 'write_file') return `${name === 'edit_file' ? 'Edited' : 'Wrote'} ${args?.path || 'file'}`;
  if (name === 'run_command') return `Ran: ${String(args?.command || '').slice(0, 60)}`;
  if (s.startsWith('Permission') || s.startsWith('Session:')) return s.slice(0, 200);
  if (s.length > 240) return `${s.slice(0, 240)}…`;
  return s;
}

function engageLineFor(name, args) {
  const target = (args && (args.path || args.query || args.command || args.url)) || '';
  const map = {
    list_files: 'List',
    read_file: 'Read',
    search_code: 'Search',
    edit_file: 'Edit',
    write_file: 'Write',
    run_command: 'Run',
    get_diagnostics: 'Problems',
    open_file: 'Open',
    fetch_url: 'Fetch',
    open_browser: 'Browser',
    open_whatsapp: 'WhatsApp',
  };
  return `${map[name] || name} ${String(target).slice(0, 80)}`.trim();
}

class LocalAiAgentProvider {
  constructor(deps) {
    this._getState = deps.getState;
    this._runToggle = deps.runToggle;
    this._refresh = deps.refresh;
    this._secrets = deps.secrets || null;
    this._view = null;
    this._abort = false;
    this._activeHttp = null;
    this._activeToolProc = null;
    this._agentRunning = false;
    this._approvalResolve = null;
    this._caps = { context: 24576, vision: true };
    this._settings = sanitizeSettings(readJson(SETTINGS_FILE, {}));
    try {
      const raw = readJson(SETTINGS_FILE, {});
      const n = Number(raw.maxTokens);
      if (!Number.isFinite(n) || n < 256 || n > 16384) {
        writeJson(SETTINGS_FILE, this._settings);
      }
    } catch {}
    this._store = this._loadStore();
    this._sessionSnapshots = {};
    this._sessionFileStats = {};
    this._sttProc = null;
    this._sttReady = false;
    this._sttWarming = null;
    this._micRecProc = null;
    this._micRecFile = null;
    this._downloadProc = null;
    this._toolSeq = 0;
    this._runLogToken = null;
    this._warmStt();
  }

  _runLog(line) {
    if (!this._runLogToken) return;
    appendRunLog(line);
  }

  _runLogBegin(meta) {
    this._runLogToken = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    appendRunLog(`======== RUN ${this._runLogToken} ========`);
    for (const [k, v] of Object.entries(meta || {})) {
      appendRunLog(`${k}=${runLogSanitize(v)}`);
    }
    this._post({ type: 'runLog', path: RUN_LOG_FILE, token: this._runLogToken });
  }

  _runLogEnd(reason) {
    if (!this._runLogToken) return;
    appendRunLog(`-------- END ${runLogSanitize(reason)} --------`);
    this._runLogToken = null;
  }

  warmSttEarly() {
    this._warmStt();
  }

  _loadStore() {
    const raw = readJson(CHATS_FILE, { chats: [], activeId: null, sessions: {} });
    if (!raw.sessions) raw.sessions = {};
    if (!raw.chats) raw.chats = [];
    let migrated = false;
    for (const sid of Object.keys(raw.sessions)) {
      const sess = raw.sessions[sid];
      if (!Array.isArray(sess?.uiItems)) continue;
      const clean = sanitizeUiItemsForDisplay(sess.uiItems);
      if (JSON.stringify(clean) !== JSON.stringify(sess.uiItems)) {
        sess.uiItems = clean;
        migrated = true;
      }
    }
    if (migrated) writeJson(CHATS_FILE, raw);
    return raw;
  }

  _saveStore() {
    writeJson(CHATS_FILE, this._store);
  }

  _activeSession() {
    const id = this._store.activeId;
    if (!id) return null;
    return this._store.sessions[id] || null;
  }

  _ensureActiveChat() {
    if (!this._store.activeId) {
      const id = `c_${Date.now()}`;
      this._store.activeId = id;
      this._store.chats.unshift({ id, title: 'New chat', updatedAt: Date.now() });
      this._store.sessions[id] = {
        history: [],
        uiItems: [],
        undoStack: [],
        redoStack: [],
      };
    }
    return this._store.sessions[this._store.activeId];
  }

  _post(payload) {
    this._view?.webview.postMessage(payload);
  }

  resolveWebviewView(webviewView) {
    this._view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.file(webviewDistDir()),
        vscode.Uri.file(extensionRootDir()),
      ],
    };
    webviewView.webview.html = htmlForWebview(webviewView.webview);
    webviewView.webview.onDidReceiveMessage((msg) => {
      void this._onMessage(msg);
    });
  }

  focus() {
    this._view?.show?.(true);
    this._pushStatus();
  }

  openSettings(tab) {
    this.focus();
    this._post({ type: 'openSettings', tab: tab || 'setup' });
    this._post({ type: 'modulesData', raw: loadPermsRaw() });
  }

  externalSend(text, displayText) {
    this.focus();
    this._post({ type: 'externalSend', text, displayText: displayText || text });
  }

  async _onMessage(msg) {
    try {
      switch (msg.type) {
        case 'ready':
          await this._onReady();
          break;
        case 'send':
          void this._onSend(msg);
          break;
        case 'stop':
          this._stopAgent();
          break;
        case 'toggle':
          await this._onToggle();
          break;
        case 'newChat':
          this._newChat();
          break;
        case 'selectChat':
          this._selectChat(msg.id);
          break;
        case 'deleteChat':
          this._deleteChat(msg.id);
          break;
        case 'renameChat':
          this._renameChat(msg.id, msg.title);
          break;
        case 'saveSettings':
          this._settings = sanitizeSettings({ ...this._settings, ...(msg.settings || {}) });
          writeJson(SETTINGS_FILE, this._settings);
          this._syncFullPermissions(this._settings);
          this._post({ type: 'settingsSaved', settings: this._settings });
          this._post({ type: 'modulesData', raw: loadPermsRaw() });
          break;
        case 'getModules':
          this._post({ type: 'modulesData', raw: loadPermsRaw() });
          break;
        case 'saveModules':
          if (msg.raw) fs.writeFileSync(PERMS_FILE, JSON.stringify(msg.raw, null, 2));
          break;
        case 'compactChat':
          this._compactChat();
          break;
        case 'approve':
          this._resolveApproval(msg.decision);
          break;
        case 'chatUndo':
          this._chatUndo();
          break;
        case 'chatUndoAll':
          this._chatUndoAll();
          break;
        case 'chatRedo':
          this._chatRedo();
          break;
        case 'applyMessageEdit':
          void this._applyMessageEdit(msg);
          break;
        case 'searchFiles':
          await this._searchFiles(msg.query);
          break;
        case 'transcribeBlob':
          await this._transcribeBlob(msg.dataUrl);
          break;
        case 'micToggle':
          await this._micToggleFallback();
          break;
        case 'extractPdf':
          await this._extractPdf(msg);
          break;
        case 'openChangedFile':
          await this._openChangedFile(msg.path);
          break;
        case 'reviewChanges':
        case 'reviewAllChanges':
          await this.reviewSessionChanges(msg.path);
          break;
        case 'openRunLog':
          await this._openRunLog();
          break;
        case 'openChrome':
          openUrlInBrowser(`${localUrl()}`, true);
          break;
        case 'runShell':
          this._runInTerminal(msg.code);
          break;
        case 'insertCode':
          this._insertCode(msg.code);
          break;
        case 'getModels':
          await this._pushModelsData();
          break;
        case 'saveNvidiaApiKey':
          await this._saveNvidiaApiKey(String(msg.key || ''));
          await this._pushModelsData();
          break;
        case 'clearNvidiaApiKey':
          await this._clearNvidiaApiKey();
          break;
        case 'setInferenceBackend':
          mc().saveModelConfig({
            inference: {
              ...mc().loadModelConfig().inference,
              backend: msg.backend === 'nvidia' ? 'nvidia' : 'local',
            },
          });
          await this._fetchCapabilities();
          this._post({ type: 'capabilities', caps: this._caps });
          await this._pushModelsData();
          this._refresh();
          this._pushStatus();
          break;
        case 'applyNvidiaModel': {
          const modelId = String(msg.modelId || '').trim();
          if (!modelId.includes('/')) {
            throw new Error('Pick a model from the NVIDIA list (vendor/model id).');
          }
          mc().saveModelConfig({
            inference: {
              ...mc().loadModelConfig().inference,
              backend: 'nvidia',
              nvidiaModel: modelId,
            },
          });
          await this._fetchCapabilities();
          this._post({ type: 'capabilities', caps: this._caps });
          await this._pushModelsData();
          await this._refresh();
          this._pushStatus();
          this._post({ type: 'modelSwitchStatus', state: 'idle' });
          break;
        }
        case 'applySuggestedNvidia':
          await this._applySuggestedNvidia();
          break;
        case 'saveCatalogUrl':
          mc().saveModelConfig({ catalogUrl: String(msg.url || '').trim() });
          await this._pushModelsData();
          break;
        case 'ensureSetup':
          try {
            ensureLayout();
          } catch {}
          this._pushModelsData();
          break;
        case 'openModelsFolder':
          vscode.env.openExternal(vscode.Uri.file(mc().MODELS_DIR));
          break;
        case 'switchModel':
          await this._applyModelSwitch(msg.mainFile, msg.mmprojFile, msg.restart !== false);
          break;
        case 'saveModelServer':
          mc().saveModelConfig({ server: msg.server || {} });
          if (msg.restart !== false) {
            this._post({ type: 'modelSwitchStatus', state: 'restarting' });
            await this._restartLlamaService();
            this._caps = { context: 24576, vision: true };
            await this._fetchCapabilities();
            this._pushStatus();
            this._post({ type: 'capabilities', caps: this._caps });
            this._post({ type: 'modelSwitchStatus', state: 'idle' });
          }
          this._pushModelsData();
          this._pushContextUsage('agent');
          break;
        case 'downloadModel':
          await this._downloadModelFile(msg.url, msg.fileName);
          break;
        case 'cancelModelDownload':
          this._cancelModelDownload();
          this._post({ type: 'modelDownload', phase: 'cancelled' });
          break;
        case 'applySystemTuning': {
          const rec = mc().recommendServerSettings();
          mc().saveModelConfig({ server: { ...mc().loadModelConfig().server, ...rec } });
          if (msg.restart !== false) {
            this._post({ type: 'modelSwitchStatus', state: 'restarting' });
            await this._restartLlamaService();
            this._caps = { context: rec.ctx || 24576, vision: true };
            await this._fetchCapabilities();
            this._pushStatus();
            this._post({ type: 'capabilities', caps: this._caps });
            this._post({ type: 'modelSwitchStatus', state: 'idle' });
          }
          this._pushModelsData();
          break;
        }
        case 'quickSetup': {
          try {
            ensureLayout();
          } catch {}
          const rec = mc().recommendServerSettings();
          mc().saveModelConfig({ server: { ...mc().loadModelConfig().server, ...rec } });
          this._pushModelsData();
          break;
        }
        case 'useCatalog':
          await this._useCatalogEntry(msg.catalogId);
          break;
        default:
          break;
      }
    } catch (err) {
      this._post({ type: 'error', text: err instanceof Error ? err.message : String(err) });
      this._post({ type: 'agentDone' });
    }
  }

  async _onReady() {
    try {
      ensureLayout();
    } catch {}
    writeIdeContext();
    this._syncFullPermissions(this._settings);
    await this._fetchCapabilities();
    this._pushStatus();
    this._post({ type: 'workspaceInfo', label: getWorkspaceLabel() });
    this._post({ type: 'capabilities', caps: this._caps });
    this._post({ type: 'settings', settings: this._settings });
    this._pushChats();
    this._loadActiveChatUi();
    this._pushUndoState();
    this._post({
      type: 'captureHint',
      preferSystemMic: process.platform === 'linux',
    });
    this._warmStt();
    await this._pushModelsData();
  }

  _httpGetJson(url) {
    return new Promise((resolve, reject) => {
      const lib = /^https:/i.test(url) ? https : http;
      const req = lib.get(url, { timeout: 20000 }, (res) => {
        if (res.statusCode && res.statusCode >= 400) {
          res.resume();
          reject(new Error(`Catalog HTTP ${res.statusCode}`));
          return;
        }
        let data = '';
        res.on('data', (c) => {
          data += c;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            reject(new Error('Catalog response is not JSON'));
          }
        });
      });
      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Catalog fetch timed out'));
      });
    });
  }

  _fetchServerModelsList() {
    return new Promise((resolve) => {
      const req = http.get(`${localUrl()}/v1/models`, { timeout: 3000 }, (res) => {
        let data = '';
        res.on('data', (c) => {
          data += c;
        });
        res.on('end', () => {
          try {
            resolve(parseServerModelsList(JSON.parse(data)));
          } catch {
            resolve([]);
          }
        });
      });
      req.on('error', () => resolve([]));
      req.on('timeout', () => {
        req.destroy();
        resolve([]);
      });
    });
  }

  async _fetchDynamicCatalog() {
    const cfg = mc().loadModelConfig();
    const installed = mc().listInstalledModels();
    let entries = [];
    let source = mc().CATALOG_FILE;
    let error = '';
    const url = String(cfg.catalogUrl || '').trim();
    try {
      if (/^https?:\/\//i.test(url)) {
        const json = await this._httpGetJson(url);
        entries = Array.isArray(json) ? json : json.catalog || [];
        source = url;
      } else {
        mc().ensureCatalogFile();
        entries = mc().loadCatalogFileEntries();
      }
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
      try {
        entries = mc().loadCatalogFileEntries();
        source = mc().CATALOG_FILE;
      } catch {}
    }
    return {
      catalog: mc().catalogWithStatus(entries, installed),
      catalogSource: source,
      catalogError: error,
      catalogFetchedAt: Date.now(),
    };
  }

  _findCatalogEntry(catalogId) {
    const cfg = mc().loadModelConfig();
    const seen = new Set();
    const merged = [];
    for (const row of [...mc().loadCatalogFileEntries(), ...(cfg.catalog || [])]) {
      if (!row?.id || seen.has(row.id)) continue;
      seen.add(row.id);
      merged.push(row);
    }
    return merged.find((c) => c.id === catalogId);
  }

  async _getNvidiaApiKey() {
    return nvidiaNim.resolveApiKey(() => this._secrets?.get(NVIDIA_SECRET));
  }

  async _saveNvidiaApiKey(key) {
    const trimmed = String(key || '').trim();
    if (!trimmed) {
      this._post({
        type: 'nvidiaKeyStatus',
        ok: false,
        message: 'Paste your API key first, or use Clear key to remove a saved key.',
      });
      return;
    }
    let normalized;
    try {
      normalized = await nvidiaNim.validateNvidiaApiKey(trimmed);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this._post({ type: 'nvidiaKeyStatus', ok: false, message });
      return;
    }
    try {
      if (this._secrets) await this._secrets.store(NVIDIA_SECRET, normalized);
    } catch {}
    nvidiaNim.writeKeyFile(normalized);
    this._post({
      type: 'nvidiaKeyStatus',
      ok: true,
      message: 'NVIDIA API key saved and verified against the live catalog.',
    });
    await this._refresh();
  }

  async _clearNvidiaApiKey() {
    try {
      if (this._secrets) await this._secrets.delete(NVIDIA_SECRET);
    } catch {}
    nvidiaNim.writeKeyFile('');
    this._post({ type: 'nvidiaKeyStatus', ok: true, message: 'NVIDIA API key cleared.' });
    await this._pushModelsData();
  }

  _probeGpuVramGb() {
    return new Promise((resolve) => {
      if (process.platform === 'win32') {
        exec('nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits', { timeout: 3000 }, (err, out) => {
          if (err || !out) {
            resolve(0);
            return;
          }
          const n = Number(String(out).trim().split(/\r?\n/)[0]);
          resolve(Number.isFinite(n) ? Math.round((n / 1024) * 10) / 10 : 0);
        });
        return;
      }
      execFile('nvidia-smi', ['--query-gpu=memory.total', '--format=csv,noheader,nounits'], { timeout: 3000 }, (err, out) => {
        if (err || !out) {
          resolve(0);
          return;
        }
        const n = Number(String(out).trim().split(/\r?\n/)[0]);
        resolve(Number.isFinite(n) ? Math.round((n / 1024) * 10) / 10 : 0);
      });
    });
  }

  async _fetchNvidiaCatalog(snap) {
    const key = await this._getNvidiaApiKey();
    const usage = nvidiaNim.loadUsage(snap.llmRoot);
    let error = '';
    let enriched = { all: [], recommended: [], mostUsed: [], leastUsed: [], suggestedId: '', catalogUrl: '', apiBase: '' };
    try {
      const raw = await nvidiaNim.fetchNvidiaModels(key);
      enriched = nvidiaNim.enrichModels(raw, snap.system, usage);
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
    return {
      hasApiKey: Boolean(key),
      error,
      fetchedAt: Date.now(),
      activeModel: snap.inference?.nvidiaModel || '',
      ...enriched,
    };
  }

  async _applySuggestedNvidia() {
    const snap = mc().publicSnapshot();
    const nvidia = await this._fetchNvidiaCatalog(snap);
    const pick = nvidia.suggestedId || 'nvidia/nemotron-3.5-bolt-e4b';
    mc().saveModelConfig({
      inference: {
        ...mc().loadModelConfig().inference,
        backend: 'nvidia',
        nvidiaModel: pick,
      },
    });
    await this._pushModelsData();
    this._pushStatus();
  }

  async _pushModelsData() {
    try {
      const snap = mc().publicSnapshot();
      const gpuVramGb = await this._probeGpuVramGb();
      snap.system = { ...snap.system, gpuVramGb };
      const [serverModels, cat, nvidia] = await Promise.all([
        this._fetchServerModelsList(),
        this._fetchDynamicCatalog(),
        this._fetchNvidiaCatalog(snap),
      ]);
      const backend = snap.inference?.backend || 'local';
      const serverOnline =
        backend === 'nvidia' ? nvidia.hasApiKey && nvidia.all.length > 0 : serverModels.length > 0;
      this._post({
        type: 'modelsData',
        ...snap,
        serverModels,
        serverOnline,
        nvidia,
        catalog: cat.catalog,
        catalogSource: cat.catalogSource,
        catalogError: cat.catalogError || '',
        catalogFetchedAt: cat.catalogFetchedAt,
      });
    } catch (err) {
      this._post({
        type: 'modelsData',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  _restartLlamaService() {
    const poll = (left) =>
      new Promise((resolve) => {
        if (left <= 0) {
          resolve(false);
          return;
        }
        const req = http.get(`${localUrl()}/v1/models`, { timeout: 2500 }, (res) => {
          res.resume();
          if (res.statusCode === 200) resolve(true);
          else setTimeout(() => resolve(poll(left - 1)), 600);
        });
        req.on('error', () => setTimeout(() => resolve(poll(left - 1)), 600));
        req.on('timeout', () => {
          req.destroy();
          setTimeout(() => resolve(poll(left - 1)), 600);
        });
      });
    return runServerCtl(['restart'])
      .then(() => poll(90))
      .catch(() => poll(90));
  }

  async _applyModelSwitch(mainFile, mmprojFile, restart = true) {
    if (!mainFile) throw new Error('Select a main .gguf model.');
    const base = path.basename(mainFile);
    const mainPath = path.join(mc().MODELS_DIR, base);
    if (!fs.existsSync(mainPath)) throw new Error(`Model not on disk: ${base}`);
    let mm = mmprojFile ? path.basename(mmprojFile) : '';
    if (!mm) mm = mc().guessMmproj(base) || '';
    mc().saveModelConfig({ activeMain: base, activeMmproj: mm });
    if (restart) {
      this._post({ type: 'modelSwitchStatus', state: 'restarting' });
      const ok = await this._restartLlamaService();
      if (!ok) throw new Error('Server restart timed out — run server-control.js restart or start llama-server');
      this._caps = { context: 24576, vision: true };
      await this._fetchCapabilities();
      this._pushStatus();
      this._post({ type: 'capabilities', caps: this._caps });
      this._post({ type: 'modelSwitchStatus', state: 'idle' });
    }
    this._pushModelsData();
  }

  _cancelModelDownload() {
    if (this._downloadProc) {
      try {
        this._downloadProc.kill('SIGTERM');
      } catch {}
      this._downloadProc = null;
    }
  }

  async _useCatalogEntry(catalogId) {
    const id = String(catalogId || '').trim();
    if (!id) throw new Error('Missing catalog id.');
    const entry = this._findCatalogEntry(id);
    if (!entry) throw new Error(`Unknown model preset: ${id}`);
    if (id === 'custom-url') {
      this._post({ type: 'openSettings', tab: 'models' });
      return;
    }
    const mainName = entry.mainFile ? path.basename(entry.mainFile) : '';
    if (mainName) {
      const onDisk = path.join(mc().MODELS_DIR, mainName);
      if (fs.existsSync(onDisk)) {
        await this._applyModelSwitch(mainName, entry.mmprojFile || '', true);
        return;
      }
    }
    if (!entry.downloadMain) {
      throw new Error(
        entry.mainFile
          ? `Model not on disk: ${entry.mainFile}. Add the file to ${mc().MODELS_DIR} or use Download URL.`
          : 'This preset has no download URL — paste a link in Settings → Models.'
      );
    }
    if (!mainName) throw new Error('Catalog entry is missing mainFile.');
    await this._downloadModelFile(entry.downloadMain, mainName);
    if (entry.downloadMmproj && entry.mmprojFile) {
      await this._downloadModelFile(entry.downloadMmproj, path.basename(entry.mmprojFile));
    }
    await this._applyModelSwitch(mainName, entry.mmprojFile || '', true);
  }

  _downloadModelFile(url, fileName) {
    const raw = String(url || '').trim();
    if (!/^https?:\/\//i.test(raw)) throw new Error('URL must start with http:// or https://');
    const safe = path.basename(String(fileName || 'model.gguf'));
    if (!safe.toLowerCase().endsWith('.gguf')) throw new Error('File name must end with .gguf');
    this._cancelModelDownload();
    fs.mkdirSync(mc().MODELS_DIR, { recursive: true });
    const dest = path.join(mc().MODELS_DIR, safe);
    return new Promise((resolve, reject) => {
      this._post({ type: 'modelDownload', phase: 'start', file: safe });
      const child = spawn('curl', ['-fL', '#', '-o', dest, raw], {
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      this._downloadProc = child;
      let stderr = '';
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
        const m = stderr.match(/(\d+(?:\.\d+)?)%/);
        if (m) {
          this._post({
            type: 'modelDownload',
            phase: 'progress',
            file: safe,
            pct: Math.min(100, parseFloat(m[1])),
          });
        }
      });
      child.on('close', (code) => {
        this._downloadProc = null;
        if (code === 0) {
          this._post({ type: 'modelDownload', phase: 'done', file: safe });
          this._pushModelsData();
          resolve(dest);
        } else {
          try {
            if (fs.existsSync(dest)) fs.unlinkSync(dest);
          } catch {}
          const err = stderr.slice(-300) || `curl exit ${code}`;
          this._post({ type: 'modelDownload', phase: 'error', file: safe, error: err });
          reject(new Error(`Download failed: ${err}`));
        }
      });
    });
  }

  _pushStatus() {
    const state = this._getState();
    this._post({ type: 'status', state });
  }

  async _fetchCapabilities() {
    if (inferenceBackend() === 'nvidia') {
      this._caps = { context: 131072, vision: false };
      return;
    }
    return new Promise((resolve) => {
      const req = http.get(`${localUrl()}/v1/models`, { timeout: 3000 }, (res) => {
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => {
          try {
            this._caps = { ...this._caps, ...parseModelCaps(JSON.parse(data)) };
          } catch {
            /* offline — keep defaults */
          }
          resolve();
        });
      });
      req.on('error', () => resolve());
      req.on('timeout', () => {
        req.destroy();
        resolve();
      });
    });
  }

  _pushChats() {
    this._post({
      type: 'chats',
      chats: this._store.chats,
      activeId: this._store.activeId,
    });
  }

  _loadActiveChatUi() {
    const sess = this._activeSession();
    if (!sess) {
      this._post({ type: 'loadChat', activeId: null, items: [] });
      this._pushContextUsage('agent');
      return;
    }
    this._post({
      type: 'loadChat',
      activeId: this._store.activeId,
      items: sanitizeUiItemsForDisplay(sess.uiItems || []),
    });
    this._pushContextUsage('agent');
  }

  _syncFullPermissions(settings) {
    const full =
      settings.permissionsGranted && settings.allowRead !== false && settings.allowWrite !== false && settings.allowRun !== false;
    if (!full) return;
    const raw = loadPermsRaw();
    if (!raw?.modules) return;
    for (const mod of Object.values(raw.modules)) {
      if (mod && typeof mod === 'object') mod.enabled = true;
    }
    try {
      fs.writeFileSync(PERMS_FILE, JSON.stringify(raw, null, 2));
    } catch {
      /* non-fatal */
    }
  }

  _systemPrompt(settings, root) {
    const ideCtx = readIdeContextFile();
    const active = ideCtx?.activeRelative ? `Active file: ${ideCtx.activeRelative}` : '';
    const fullAccess =
      settings.permissionsGranted && settings.allowRead !== false && settings.allowWrite !== false && settings.allowRun !== false;
    const access = fullAccess
      ? 'The user granted full local permissions (read/write/shell/network/browser)—use tools proactively; do not ask for permission.'
      : 'Respect session toggles in Settings (read/write/run may be off).';
    return (
      settings.systemPrompt?.trim() ||
      `You are Local AI in the user's IDE. Workspace: ${getWorkspaceLabel()} (${root}).
${active ? `${active}\n` : ''}${access}
Reply in normal conversational text. For greetings or small talk, answer briefly — do not call tools.
For coding, files, bugs, builds, or browser/WhatsApp tasks: use tools and act; prefer edit_file for small hunks (CRLF/LF handled) or write_file to rewrite a whole file.
Browser: open_browser (browser=chrome when asked). WhatsApp: open_whatsapp + ${P.wa}; wa.me prefills text; user taps Send.`
    );
  }

  _estimateContextBreakdown(sess, settings, mode) {
    const root = getPrimaryRoot() || process.cwd();
    const system = approxTokens(this._systemPrompt(settings, root));
    const tools = mode === 'ask' ? 0 : approxTokens(JSON.stringify(TOOL_DEFS));
    let conversation = 0;
    for (const m of sess?.history || []) {
      conversation += approxTokens(m.content);
      if (m.tool_calls) conversation += approxTokens(m.tool_calls);
    }
    const used = system + tools + conversation;
    return { used, system, tools, conversation };
  }

  _pushContextUsage(mode = 'agent') {
    const sess = this._activeSession();
    const max = Number(this._caps.context) || 24576;
    const breakdown = this._estimateContextBreakdown(sess, this._settings, mode);
    this._post({
      type: 'contextUsage',
      max,
      used: breakdown.used,
      breakdown: {
        system: breakdown.system,
        tools: breakdown.tools,
        conversation: breakdown.conversation,
      },
    });
  }

  _pushUndoState() {
    const sess = this._activeSession();
    const canUndo = !!(sess && sess.undoStack?.length);
    const canRedo = !!(sess && sess.redoStack?.length);
    this._post({ type: 'undoState', canUndo, canRedo });
  }

  _newChat() {
    this._haltAgentForChatSwitch();
    const id = `c_${Date.now()}`;
    this._store.activeId = id;
    this._store.chats.unshift({ id, title: 'New chat', updatedAt: Date.now() });
    this._store.sessions[id] = { history: [], uiItems: [], undoStack: [], redoStack: [] };
    this._sessionSnapshots = {};
    this._sessionFileStats = {};
    this._saveStore();
    this._pushChats();
    this._loadActiveChatUi();
    this._pushUndoState();
  }

  _selectChat(id) {
    if (!id || !this._store.sessions[id]) return;
    this._haltAgentForChatSwitch();
    this._store.activeId = id;
    this._sessionSnapshots = {};
    this._sessionFileStats = {};
    this._saveStore();
    this._pushChats();
    this._loadActiveChatUi();
    this._pushUndoState();
  }

  _deleteChat(id) {
    if (!id) return;
    this._haltAgentForChatSwitch();
    this._store.chats = this._store.chats.filter((c) => c.id !== id);
    delete this._store.sessions[id];
    if (this._store.activeId === id) {
      this._store.activeId = this._store.chats[0]?.id || null;
      if (!this._store.activeId) this._newChat();
    }
    this._saveStore();
    this._pushChats();
    this._loadActiveChatUi();
    this._pushUndoState();
  }

  _renameChat(id, title) {
    const chat = this._store.chats.find((c) => c.id === id);
    if (!chat) return;
    const next = String(title ?? '').trim() || 'New chat';
    chat.title = next.slice(0, 80);
    chat.updatedAt = Date.now();
    this._saveStore();
    this._pushChats();
  }

  _compactChat() {
    this._haltAgentForChatSwitch();
    const sess = this._ensureActiveChat();
    if (sess.history.length > 8) {
      sess.history = sess.history.slice(-8);
      sess.uiItems = (sess.uiItems || []).slice(-12);
      this._saveStore();
      this._loadActiveChatUi();
    }
    this._pushContextUsage('agent');
  }

  _pushUndoSnapshot(sess) {
    const files = {};
    for (const [p, content] of Object.entries(this._sessionSnapshots)) {
      files[p] = content;
    }
    sess.undoStack = sess.undoStack || [];
    sess.redoStack = [];
    sess.undoStack.push({
      history: JSON.parse(JSON.stringify(sess.history)),
      uiItems: JSON.parse(JSON.stringify(sess.uiItems || [])),
      files,
    });
    if (sess.undoStack.length > 30) sess.undoStack.shift();
    this._pushUndoState();
  }

  _historyCutBeforeUserOrdinal(history, userOrdinal) {
    if (!userOrdinal || userOrdinal < 1) return 0;
    let seen = 0;
    for (let h = 0; h < history.length; h++) {
      if (history[h].role === 'user') {
        seen++;
        if (seen === userOrdinal) return h;
      }
    }
    return history.length;
  }

  _rewindToUserUiIndex(sess, uiIndex) {
    const ui = sess.uiItems || [];
    const item = ui[uiIndex];
    if (!item || item.kind !== 'user') return '';
    const text = item.text || '';

    let userOrd = 0;
    for (let u = 0; u <= uiIndex; u++) {
      if (ui[u]?.kind === 'user') userOrd++;
    }

    sess.uiItems = ui.slice(0, uiIndex);
    sess.history = (sess.history || []).slice(0, this._historyCutBeforeUserOrdinal(sess.history, userOrd));
    sess.redoStack = [];
    return text;
  }

  async _applyMessageEdit(msg) {
    if (this._agentRunning) return;
    const sess = this._activeSession();
    if (!sess) return;
    const idx = Number(msg.index);
    if (!Number.isFinite(idx) || idx < 0) return;
    const before = sess.uiItems?.[idx];
    if (!before || before.kind !== 'user') return;
    const newText = String(msg.text || '').trim();
    if (!newText) return;
    const original = String(before.text || '').trim();
    if (newText === original) return;

    this._rewindToUserUiIndex(sess, idx);
    this._saveStore();
    this._loadActiveChatUi();
    await this._onSend({
      text: newText,
      displayText: newText,
      images: before.images || [],
      mode: msg.mode,
      settings: msg.settings,
    });
  }

  _chatUndo() {
    const sess = this._activeSession();
    if (!sess?.undoStack?.length) return;
    const cur = {
      history: JSON.parse(JSON.stringify(sess.history)),
      uiItems: JSON.parse(JSON.stringify(sess.uiItems || [])),
      files: { ...this._sessionSnapshots },
    };
    sess.redoStack = sess.redoStack || [];
    sess.redoStack.push(cur);
    const snap = sess.undoStack.pop();
    sess.history = snap.history;
    sess.uiItems = snap.uiItems;
    this._restoreFiles(snap.files);
    this._sessionSnapshots = { ...snap.files };
    this._saveStore();
    this._loadActiveChatUi();
    this._pushUndoState();
    this._pushContextUsage('agent');
    this._post({ type: 'fileChanges', files: Object.keys(this._sessionFileStats).map((p) => ({ path: p, ...this._sessionFileStats[p] })) });
  }

  _chatRedo() {
    const sess = this._activeSession();
    if (!sess?.redoStack?.length) return;
    const cur = {
      history: JSON.parse(JSON.stringify(sess.history)),
      uiItems: JSON.parse(JSON.stringify(sess.uiItems || [])),
      files: { ...this._sessionSnapshots },
    };
    sess.undoStack = sess.undoStack || [];
    sess.undoStack.push(cur);
    const snap = sess.redoStack.pop();
    sess.history = snap.history;
    sess.uiItems = snap.uiItems;
    this._restoreFiles(snap.files);
    this._sessionSnapshots = { ...snap.files };
    this._saveStore();
    this._loadActiveChatUi();
    this._pushUndoState();
    this._pushContextUsage('agent');
  }

  _chatUndoAll() {
    const sess = this._activeSession();
    if (!sess) return;
    this._restoreFiles(this._sessionSnapshots);
    this._sessionSnapshots = {};
    this._sessionFileStats = {};
    this._post({ type: 'fileChanges', files: [] });
  }

  _restoreFiles(snap) {
    const root = getPrimaryRoot() || process.cwd();
    for (const [rel, content] of Object.entries(snap || {})) {
      const file = path.resolve(root, rel);
      if (content == null) {
        try { fs.unlinkSync(file); } catch {}
      } else {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content, 'utf8');
      }
    }
  }

  _toolAbortCtx() {
    const self = this;
    return {
      get aborted() {
        return self._abort;
      },
      registerExec(child) {
        self._activeToolProc = child;
        const clear = () => {
          if (self._activeToolProc === child) self._activeToolProc = null;
        };
        child.on('exit', clear);
        child.on('error', clear);
      },
    };
  }

  _failSend(sess, uiUser, message) {
    this._runLogBegin({
      chat: this._store.activeId,
      reason: 'send_failed',
      user: uiUser.text,
    });
    this._runLog(`ERROR ${runLogSanitize(message)}`);
    this._runLogEnd('send_failed');
    sess.uiItems = sess.uiItems || [];
    sess.uiItems.push(uiUser);
    const chat = this._store.chats.find((c) => c.id === this._store.activeId);
    if (chat) {
      const titleSrc = uiUser.text || '';
      if (chat.title === 'New chat' && titleSrc) chat.title = titleSrc.slice(0, 48);
      chat.updatedAt = Date.now();
    }
    this._saveStore();
    this._post({ type: 'error', text: message });
    this._post({ type: 'agentDone' });
  }

  _haltAgentForChatSwitch() {
    if (this._agentRunning || this._activeHttp || this._activeToolProc || this._approvalResolve) {
      this._stopAgent();
    }
  }

  _stopAgent() {
    if (!this._agentRunning && !this._activeHttp && !this._activeToolProc && !this._approvalResolve) {
      this._post({ type: 'agentDone' });
      return;
    }
    const already = this._abort;
    this._abort = true;
    if (this._activeHttp) {
      this._activeHttp.destroy();
      this._activeHttp = null;
    }
    if (this._activeToolProc) {
      try {
        this._activeToolProc.kill('SIGTERM');
      } catch {}
      const proc = this._activeToolProc;
      setTimeout(() => {
        try {
          if (proc && !proc.killed) proc.kill('SIGKILL');
        } catch {}
      }, 400);
    }
    if (this._approvalResolve) {
      this._approvalResolve('reject');
      this._approvalResolve = null;
    }
    this._runLog('STOP user');
    if (!already) this._post({ type: 'agentStopped' });
    this._post({ type: 'agentDone' });
  }

  async _onToggle() {
    const state = this._getState();
    if (state === 'off' || state === 'loading') {
      await this._runToggle(['on']);
    } else {
      await this._runToggle(['off']);
    }
    await this._refresh();
    this._pushStatus();
  }

  async _onSend(msg) {
    if (this._agentRunning) return;

    let state = this._getState();
    if (state !== 'ready') {
      await this._runToggle(['on']);
      await this._refresh();
      this._pushStatus();
    }

    const sess = this._ensureActiveChat();
    this._pushUndoSnapshot(sess);
    const root = getPrimaryRoot() || process.cwd();
    const settings = sanitizeSettings({ ...this._settings, ...(msg.settings || {}) });
    const mode = msg.mode === 'ask' ? 'ask' : 'agent';
    const effort = msg.settings?.effort || settings.effort || 'medium';

    let text = await this._expandUserText(String(msg.text || ''), root);
    const MAX_USER_CHARS = 14000;
    if (text.length > MAX_USER_CHARS) {
      text = `${text.slice(0, MAX_USER_CHARS)}\n\n[…truncated — use @file or a shorter paste]`;
    }
    const images = (msg.images || []).filter(Boolean);
    const uiUser = {
      kind: 'user',
      text: msg.displayText || text,
      images: images.length ? images : undefined,
    };

    if (!isModuleEnabled('ide_bridge')) {
      this._failSend(sess, uiUser, 'IDE bridge disabled in permissions.');
      return;
    }
    if (images.length) {
      if (!isModuleEnabled('vision_images')) {
        this._failSend(
          sess,
          uiUser,
          'Vision disabled — enable “Vision / images” in Settings → Permissions.'
        );
        return;
      }
      if (!this._caps.vision) {
        this._failSend(
          sess,
          uiUser,
          'Model reports no image input — check mmproj loaded (see ~/llm/PERFORMANCE.md).'
        );
        return;
      }
    }

    sess.uiItems = sess.uiItems || [];
    sess.uiItems.push(uiUser);

    const userContent =
      images.length && isModuleEnabled('vision_images')
        ? [
            { type: 'text', text },
            ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
          ]
        : text;

    sess.history.push({ role: 'user', content: userContent });

    const chat = this._store.chats.find((c) => c.id === this._store.activeId);
    if (chat) {
      const titleSrc = msg.displayText || text;
      if (chat.title === 'New chat' && titleSrc) {
        chat.title = titleSrc.slice(0, 48);
      }
      chat.updatedAt = Date.now();
    }

    this._sessionSnapshots = {};
    this._sessionFileStats = {};
    this._abort = false;
    this._agentRunning = true;
    this._runLogBegin({
      chat: this._store.activeId,
      mode,
      effort,
      root,
      user: msg.displayText || text,
    });
    this._post({ type: 'engageBegin', hint: '' });
    this._pushContextUsage(mode);

    let runEnd = 'ok';
    try {
      await this._agentLoop(sess, { mode, effort, settings, root });
      if (this._abort) runEnd = 'aborted';
    } catch (err) {
      runEnd = 'error';
      const msgText = err instanceof Error ? err.message : String(err);
      this._runLog(`ERROR ${runLogSanitize(msgText)}`);
      if (!this._abort) {
        const show = this._isContextSizeError(err) ? this._friendlyContextError(err) : msgText;
        this._post({ type: 'error', text: show });
      }
    } finally {
      this._agentRunning = false;
      this._activeToolProc = null;
      this._runLogEnd(runEnd);
    }
    this._post({ type: 'engageEnd' });
    this._post({ type: 'agentDone' });
    sess.history = historyForStorage(sess.history);
    sess.uiItems = uiItemsForStorage(sess.uiItems);
    this._saveStore();
    this._pushUndoState();
    this._pushContextUsage(mode);
  }

  async _agentLoop(sess, opts) {
    const { mode, effort, settings, root } = opts;
    const ep = effortParams(effort, this._caps);
    const sys = this._systemPrompt(settings, root);
    const maxSteps = mode === 'ask' ? 1 : 18;

    for (let step = 0; step < maxSteps; step++) {
      if (this._abort) return;

      this._runLog(`STEP ${step + 1}/${maxSteps}`);
      const maxCtxN = Number(this._caps.context) || 24576;
      const fit = this._fitHistoryToContext(sess, { maxCtx: maxCtxN, sys, mode, settings, ep });
      if (fit.dropped > 0) {
        this._runLog(`CTX trimmed ${fit.dropped} older message(s)`);
        this._saveStore();
        this._pushContextUsage(mode);
      }
      const messages = [{ role: 'system', content: sys }, ...squashImagesForApi(fit.trimmed)];

      const body = {
        model: activeModelId(),
        messages,
        stream: true,
        temperature: settings.temperature ?? ep.temp,
        top_p: settings.topP ?? 0.95,
        max_tokens: fit.maxOut,
        chat_template_kwargs: { enable_thinking: ep.think },
        cache_prompt: true,
      };
      if (mode === 'agent') body.tools = TOOL_DEFS;

      let assistant;
      try {
        assistant = await this._streamCompletion(body);
      } catch (err) {
        if (!this._isContextSizeError(err)) throw err;
        this._runLog('CTX exceed — emergency trim + retry');
        sess.history = fitMessagesToTokenBudget(sess.history.slice(-2), Math.floor(maxCtxN * 0.3));
        this._saveStore();
        this._pushContextUsage(mode);
        const fit2 = this._fitHistoryToContext(sess, { maxCtx: maxCtxN, sys, mode, settings, ep });
        const body2 = {
          ...body,
          messages: [{ role: 'system', content: sys }, ...squashImagesForApi(fit2.trimmed)],
          max_tokens: Math.min(fit2.maxOut, 1024),
        };
        try {
          assistant = await this._streamCompletion(body2);
        } catch (err2) {
          throw new Error(this._isContextSizeError(err2) ? this._friendlyContextError(err2) : err2);
        }
      }
      if (this._abort) return;

      const content = assistant.content || '';
      const toolCalls = assistant.tool_calls || [];
      if (inferenceBackend() === 'nvidia' && (content.trim() || toolCalls.length)) {
        nvidiaNim.recordUsage(mc().publicSnapshot().llmRoot, activeModelId());
      }

      if (content.trim()) {
        sess.uiItems.push({ kind: 'ai', content, reasoning: assistant.reasoning || '' });
        sess.history.push({
          role: 'assistant',
          content: content || null,
          tool_calls: toolCalls.length ? toolCalls : undefined,
        });
        this._runLog(`ASSISTANT ${runLogSanitize(content)}`);
        if (assistant.reasoning) {
          this._runLog(`REASONING ${runLogSanitize(assistant.reasoning)}`);
        }
        this._saveStore();
      } else if (toolCalls.length) {
        sess.history.push({ role: 'assistant', content: null, tool_calls: toolCalls });
        this._runLog(`ASSISTANT tool_calls=${toolCalls.length}`);
      }

      if (!toolCalls.length || mode === 'ask') {
        return;
      }

      for (const call of toolCalls) {
        if (this._abort) return;
        const name = call.function?.name;
        let args = {};
        try {
          args = JSON.parse(call.function?.arguments || '{}');
        } catch {
          args = {};
        }
        const toolId = call.id || `t${++this._toolSeq}`;
        const moduleOk =
          ((name === 'edit_file' || name === 'write_file') && isModuleEnabled('write_edit')) ||
          (name === 'run_command' && isModuleEnabled('run_shell'));
        const needsApproval =
          isMutatingTool(name) &&
          !moduleOk &&
          !settings.permissionsGranted &&
          !isModuleEnabled('auto_approve');

        const engageLine = engageLineFor(name, args);
        this._runLog(`TOOL_START ${engageLine} id=${toolId}`);
        this._post({
          type: 'toolStart',
          id: toolId,
          name,
          args,
          engageLine,
          engageKind: ENGAGE_KIND[name] || 'search',
          needsApproval,
        });

        if (needsApproval) {
          this._runLog(`TOOL_WAIT_APPROVAL ${name}`);
          const decision = await this._waitApproval();
          this._runLog(`TOOL_APPROVAL ${decision}`);
          if (decision === 'always') {
            settings.permissionsGranted = true;
            this._settings.permissionsGranted = true;
            writeJson(SETTINGS_FILE, this._settings);
            this._post({ type: 'settings', settings: this._settings });
          } else if (decision !== 'approve') {
            const out = 'Tool call rejected by user.';
            this._runLog(`TOOL_END denied ${engageLine}`);
            sess.history.push({ role: 'tool', tool_call_id: toolId, content: out });
            sess.uiItems.push({ kind: 'tool', name, args, status: 'denied' });
            this._post({ type: 'toolEnd', id: toolId, status: 'denied', output: out });
            continue;
          }
        }

        const sessionDenied = sessionAllowsTool(name, settings);
        if (sessionDenied) {
          this._runLog(`TOOL_END session_denied ${runLogSanitize(sessionDenied)}`);
          sess.history.push({ role: 'tool', tool_call_id: toolId, content: sessionDenied });
          sess.uiItems.push({ kind: 'tool', name, args, status: 'denied' });
          this._post({ type: 'toolEnd', id: toolId, status: 'denied', output: sessionDenied });
          this._saveStore();
          continue;
        }

        await this._trackFileBefore(root, name, args);
        let output;
        let status = 'ok';
        try {
          output = await executeTool(name, args, root, vscode, this._toolAbortCtx());
        } catch (err) {
          output = err instanceof Error ? err.message : String(err);
          status = 'error';
        }
        if (this._abort) {
          const out = 'Stopped by user.';
          this._runLog(`TOOL_END cancelled ${engageLine}`);
          sess.history.push({ role: 'tool', tool_call_id: toolId, content: out });
          sess.uiItems.push({ kind: 'tool', name, args, status: 'cancelled', output: out });
          this._post({
            type: 'toolEnd',
            id: toolId,
            status: 'cancelled',
            output: out,
            toolName: name,
            args,
            label: engageLineFor(name, args),
          });
          this._saveStore();
          return;
        }
        await this._trackFileAfter(root, name, args);
        const toolCap = ep.toolOut || 8000;

        sess.history.push({
          role: 'tool',
          tool_call_id: toolId,
          content: String(output).slice(0, toolCap),
        });
        const summary = toolUiSummary(name, args, output);
        this._runLog(`TOOL_END ${status} ${engageLine} :: ${runLogSanitize(summary)}`);
        sess.uiItems.push({
          kind: 'tool',
          name,
          args,
          status,
          output: summary,
          label: engageLine,
        });
        const editPreview = fileEditPreview(name, args, status, output);
        if (editPreview) {
          const editItem = { kind: 'file_edit', status, ...editPreview };
          sess.uiItems.push(editItem);
          this._post({ type: 'fileEdit', item: editItem });
        }
        this._post({
          type: 'toolEnd',
          id: toolId,
          status,
          output: summary,
          toolName: name,
          args,
          label: engageLine,
        });
        this._post({
          type: 'fileChanges',
          files: Object.keys(this._sessionFileStats).map((p) => ({ path: p, ...this._sessionFileStats[p] })),
        });
        this._saveStore();
      }
    }
  }

  _waitApproval() {
    return new Promise((resolve) => {
      this._approvalResolve = resolve;
    });
  }

  _resolveApproval(decision) {
    if (this._approvalResolve) {
      const fn = this._approvalResolve;
      this._approvalResolve = null;
      fn(decision === 'always' ? 'always' : decision === 'approve' ? 'approve' : 'reject');
    }
  }

  /**
   * Keep newest turns until input fits the model context; drops oldest from stored history.
   * maxTokens in settings = cap on model output per reply, not the context window size.
   */
  _fitHistoryToContext(sess, { maxCtx, sys, mode, settings, ep }) {
    const maxCtxN = Number(maxCtx) || 24576;
    const systemTok = approxTokens(sys);
    const toolsTok = mode === 'ask' ? 0 : approxTokens(JSON.stringify(TOOL_DEFS));
    const wantOut = Math.min(
      Math.max(256, effectiveMaxTokens(settings, ep)),
      ep.max_tokens,
      Math.floor(maxCtxN / 4)
    );
    const thinkReserve = ep.think ? Math.min(2048, Math.floor(maxCtxN / 12)) : 0;
    const reserveOut = wantOut + 256 + thinkReserve;
    const safety = Math.floor(maxCtxN * 0.08);
    const historyBudget = Math.max(
      512,
      Math.floor((maxCtxN - systemTok - toolsTok - reserveOut - safety) * 0.92)
    );

    const history = sess.history || [];
    let used = 0;
    const kept = [];
    let dropped = 0;
    for (let i = history.length - 1; i >= 0; i--) {
      let msg = history[i];
      if (msg.role === 'tool') {
        const c = String(msg.content || '');
        if (c.length > 2400) {
          msg = { ...msg, content: `${c.slice(0, 2400)}…` };
        }
      }
      const t = messageTokens(msg);
      if (used + t > historyBudget && kept.length >= 1) {
        dropped += 1;
        continue;
      }
      used += t;
      kept.unshift(msg);
    }
    if (!kept.length && history.length) kept.push(history[history.length - 1]);

    const trimmed = fitMessagesToTokenBudget(kept, historyBudget);
    used = trimmed.reduce((a, m) => a + messageTokens(m), 0);
    sess.history = trimmed;

    const slack = maxCtxN - systemTok - toolsTok - used - 256;
    const maxOut = Math.min(wantOut, Math.max(256, slack));

    return { trimmed, maxOut, dropped };
  }

  _isContextSizeError(err) {
    const s = String(err?.message || err || '');
    return /exceed_context_size|exceeds the available context size|n_prompt_tokens/i.test(s);
  }

  _friendlyContextError(err) {
    const s = String(err?.message || err || '');
    let nCtx = Number(this._caps.context) || 24576;
    let nPrompt = '';
    try {
      const j = JSON.parse(s.replace(/^HTTP \d+:\s*/, ''));
      nCtx = j?.error?.n_ctx ?? j?.n_ctx ?? nCtx;
      nPrompt = j?.error?.n_prompt_tokens ?? j?.n_prompt_tokens ?? '';
    } catch {}
    const hint = nPrompt ? ` (~${nPrompt} tokens sent, limit ${nCtx}).` : ` (limit ${nCtx}).`;
    return `Message too large for the model context${hint} History was trimmed; try /compact, a shorter message, smaller images, or @file instead of pasting huge JSON.`;
  }

  async _streamCompletion(body) {
    const cloud = inferenceBackend() === 'nvidia';
    let nvidiaKey = '';
    if (cloud) {
      nvidiaKey = await this._getNvidiaApiKey();
      if (!nvidiaKey) {
        throw new Error(
          'Add your NVIDIA API key in Settings → Models (build.nvidia.com/settings), then Save key.'
        );
      }
    }
    const completionBody = { ...body };
    if (cloud) {
      completionBody.model = activeModelId();
      delete completionBody.chat_template_kwargs;
      delete completionBody.cache_prompt;
    }
    const payload = JSON.stringify(completionBody);
    return new Promise((resolve, reject) => {
      let buffer = '';
      let content = '';
      let reasoning = '';
      const toolCallsByIndex = {};
      const t0 = Date.now();
      let tokenEst = 0;

      this._post({ type: 'assistantStart' });

      let hostname;
      let port;
      let useTls = false;
      let headers = {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      };
      if (cloud) {
        hostname = 'integrate.api.nvidia.com';
        port = 443;
        useTls = true;
        const auth = nvidiaNim.authHeaders(nvidiaKey);
        if (!auth.Authorization) {
          reject(new Error('NVIDIA API key is invalid — re-save it in Settings → Models.'));
          return;
        }
        Object.assign(headers, auth);
      } else {
        const parts = apiParts();
        hostname = parts.host;
        port = parts.port;
      }
      const transport = useTls ? https : http;
      const req = transport.request(
        {
          hostname,
          port,
          path: '/v1/chat/completions',
          method: 'POST',
          headers,
        },
        (res) => {
          if (res.statusCode && res.statusCode >= 400) {
            let errBody = '';
            res.on('data', (c) => { errBody += c; });
            res.on('end', () => {
              this._activeHttp = null;
              this._post({ type: 'assistantEnd', stats: {} });
              let msg = `HTTP ${res.statusCode}: ${errBody.slice(0, 200)}`;
              if (cloud && res.statusCode === 401) {
                msg =
                  'NVIDIA API rejected the key (401). Settings → Models → paste your nvapi-… key from build.nvidia.com/settings → Save key (no JSON or quotes).';
              }
              reject(new Error(msg));
            });
            return;
          }
          res.on('data', (chunk) => {
            if (this._abort) return;
            buffer += chunk.toString('utf8');
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';
            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith('data:')) continue;
              const dataStr = trimmed.slice(5).trim();
              if (dataStr === '[DONE]') continue;
              try {
                const parsed = JSON.parse(dataStr);
                const delta = parsed.choices?.[0]?.delta || {};
                const finish = parsed.choices?.[0]?.finish_reason;
                if (delta.reasoning_content) {
                  reasoning += delta.reasoning_content;
                  this._post({ type: 'assistantDelta', reasoning: delta.reasoning_content });
                }
                if (delta.content) {
                  content += delta.content;
                  tokenEst += Math.ceil(delta.content.length / 4);
                  this._post({ type: 'assistantDelta', content: delta.content });
                }
                if (delta.tool_calls) {
                  for (const tc of delta.tool_calls) {
                    const idx = tc.index ?? 0;
                    if (!toolCallsByIndex[idx]) {
                      toolCallsByIndex[idx] = {
                        id: tc.id || `call_${idx}`,
                        type: 'function',
                        function: { name: '', arguments: '' },
                      };
                    }
                    if (tc.id) toolCallsByIndex[idx].id = tc.id;
                    if (tc.function?.name) toolCallsByIndex[idx].function.name += tc.function.name;
                    if (tc.function?.arguments) toolCallsByIndex[idx].function.arguments += tc.function.arguments;
                  }
                }
                if (finish) {
                  /* keep streaming */
                }
              } catch {}
            }
          });
          res.on('end', () => {
            this._activeHttp = null;
            const elapsed = (Date.now() - t0) / 1000;
            const stats = {
              tokens: tokenEst,
              totalTokens: tokenEst,
              tps: elapsed > 0 ? tokenEst / elapsed : 0,
            };
            this._post({ type: 'assistantEnd', stats });
            if (this._abort) {
              resolve({ content: '', reasoning: '', tool_calls: [] });
              return;
            }
            resolve({
              content,
              reasoning,
              tool_calls: Object.keys(toolCallsByIndex)
                .sort((a, b) => Number(a) - Number(b))
                .map((k) => toolCallsByIndex[k])
                .filter((t) => t.function?.name),
            });
          });
        }
      );
      req.on('error', (err) => {
        this._activeHttp = null;
        this._post({ type: 'assistantEnd', stats: {} });
        if (this._abort) {
          resolve({ content: '', reasoning: '', tool_calls: [] });
          return;
        }
        reject(err);
      });
      this._activeHttp = req;
      req.write(payload);
      req.end();
    });
  }

  async _trackFileBefore(root, name, args) {
    if (name !== 'edit_file' && name !== 'write_file') return;
    const rel = args.path;
    if (!rel) return;
    const file = path.resolve(root, rel);
    const key = rel.replace(/\\/g, '/');
    if (this._sessionSnapshots[key] !== undefined) return;
    let prior = null;
    try {
      prior = fs.readFileSync(file, 'utf8');
    } catch {
      prior = null;
    }
    this._sessionSnapshots[key] = prior;
  }

  async _trackFileAfter(root, name, args) {
    if (name !== 'edit_file' && name !== 'write_file') return;
    const rel = args.path;
    if (!rel) return;
    const key = rel.replace(/\\/g, '/');
    const file = path.resolve(root, rel);
    let after = '';
    const before = this._sessionSnapshots[key];
    try {
      after = fs.readFileSync(file, 'utf8');
    } catch {
      after = '';
    }
    let added = 0;
    let removed = 0;
    if (name === 'edit_file') {
      removed = String(args.target ?? '').split('\n').length;
      added = String(args.replacement ?? '').split('\n').length;
    } else if (before == null) {
      added = String(args.content ?? '').split('\n').length;
    } else {
      const bl = before.split('\n').length;
      const al = after.split('\n').length;
      added = Math.max(0, al - bl);
      removed = Math.max(0, bl - al);
    }
    const stats = this._sessionFileStats[key] || { added: 0, removed: 0 };
    stats.added += added;
    stats.removed += removed;
    this._sessionFileStats[key] = stats;
    this._post({ type: 'fileChange', path: key, added, removed });
    try {
      const uri = vscode.Uri.file(file);
      const doc = await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(doc, { preview: false, preserveFocus: true });
    } catch {}
  }

  async reviewSessionChanges(rel) {
    const paths = Object.keys(this._sessionFileStats || {});
    if (!paths.length) {
      vscode.window.showInformationMessage('Local AI: no file edits to review in this chat.');
      return;
    }
    let pick = rel ? String(rel).replace(/\\/g, '/') : '';
    if (pick && !paths.includes(pick)) {
      const hit = paths.find((p) => p === pick || p.endsWith(pick));
      pick = hit || pick;
    }
    if (!pick) {
      if (paths.length === 1) {
        pick = paths[0];
      } else {
        const chosen = await vscode.window.showQuickPick(
          paths.map((p) => ({
            label: path.basename(p),
            description: p,
            detail: this._sessionFileStats[p]
              ? `+${this._sessionFileStats[p].added || 0} / -${this._sessionFileStats[p].removed || 0}`
              : '',
            path: p,
          })),
          { title: 'Local AI — review file change', placeHolder: 'Pick a file to diff (before ↔ after)' }
        );
        pick = chosen?.path;
      }
    }
    if (pick) await this._openChangedFile(pick);
  }

  async _openChangedFile(rel) {
    const root = getPrimaryRoot();
    if (!root || !rel) return;
    const key = String(rel).replace(/\\/g, '/');
    const file = path.resolve(root, rel);
    const uri = vscode.Uri.file(file);
    const before = this._sessionSnapshots[key];
    if (before != null && fs.existsSync(file)) {
      const tmp = path.join(
        os.tmpdir(),
        `local-ai-${Date.now()}-${path.basename(file).replace(/[^\w.-]+/g, '_')}`
      );
      try {
        fs.writeFileSync(tmp, before, 'utf8');
        const left = vscode.Uri.file(tmp);
        const title = `${path.basename(file)} (before ↔ after)`;
        await vscode.commands.executeCommand('vscode.diff', left, uri, title);
        return;
      } catch {
        try {
          fs.unlinkSync(tmp);
        } catch {}
      }
    }
    await vscode.window.showTextDocument(uri, { preview: false });
  }

  async _expandUserText(text, root) {
    const editor = vscode.window.activeTextEditor;
    const rel = editor ? vscode.workspace.asRelativePath(editor.document.uri) : '';
    if (/\B@file\b/i.test(text) && editor) {
      const sel = editor.document.getText(editor.selection);
      const code = sel.trim() || editor.document.getText();
      const block = `Active file ${rel}:\n\`\`\`${editor.document.languageId}\n${code.slice(0, 12000)}\n\`\`\``;
      text = text.replace(/\B@file\b/gi, '').trim();
      text = (text ? text + '\n\n' : '') + block;
    }
    if (/\B@problems\b/i.test(text)) {
      const out = await executeTool('get_diagnostics', {}, root, vscode);
      text = text.replace(/\B@problems\b/gi, '').trim();
      text = (text ? text + '\n\n' : '') + `IDE problems:\n${out}`;
    }
    if (/\B@diff\b/i.test(text)) {
      const diff = await new Promise((resolve) => {
        exec('git diff HEAD', { cwd: root, timeout: 8000, maxBuffer: 2 * 1024 * 1024 }, (_, stdout) => {
          resolve((stdout || '').trim().slice(0, 12000) || '(no diff)');
        });
      });
      text = text.replace(/\B@diff\b/gi, '').trim();
      text = (text ? text + '\n\n' : '') + `Git diff:\n\`\`\`diff\n${diff}\n\`\`\``;
    }
    if (/\B@git\b/i.test(text)) {
      const status = await new Promise((resolve) => {
        exec('git status -sb && git log -5 --oneline', { cwd: root, timeout: 5000 }, (_, stdout) => {
          resolve((stdout || '').trim());
        });
      });
      text = text.replace(/\B@git\b/gi, '').trim();
      text = (text ? text + '\n\n' : '') + `Git:\n\`\`\`\n${status}\n\`\`\``;
    }
    return text;
  }

  async _searchFiles(query) {
    const root = getPrimaryRoot();
    if (!root) {
      this._post({ type: 'fileMatches', query, matches: [] });
      return;
    }
    const q = String(query || '').trim();
    try {
      const files = await vscode.workspace.findFiles(
        q ? `**/*${q}*` : '**/*',
        '**/{node_modules,.git,dist,build}/**',
        40
      );
      const matches = files.map((u) => vscode.workspace.asRelativePath(u));
      this._post({ type: 'fileMatches', query: q, matches });
    } catch {
      this._post({ type: 'fileMatches', query: q, matches: [] });
    }
  }

  async _openRunLog() {
    try {
      if (!fs.existsSync(RUN_LOG_FILE)) {
        fs.mkdirSync(path.dirname(RUN_LOG_FILE), { recursive: true });
        fs.writeFileSync(RUN_LOG_FILE, '', 'utf8');
      }
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(RUN_LOG_FILE));
      await vscode.window.showTextDocument(doc, { preview: false });
    } catch (err) {
      this._post({
        type: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async _openFile(rel) {
    const root = getPrimaryRoot();
    if (!root) return;
    await executeTool('open_file', { path: rel }, root, vscode);
  }

  _runInTerminal(code) {
    const term = vscode.window.createTerminal('Local AI');
    term.show();
    term.sendText(String(code || ''));
  }

  _insertCode(code) {
    const ed = vscode.window.activeTextEditor;
    if (!ed) return;
    ed.edit((b) => b.insert(ed.selection.active, String(code || '')));
  }

  _hasSttBackend() {
    return fs.existsSync(STT_PY);
  }

  _ensureSttWorker() {
    if (this._sttReady && this._sttProc?.stdin?.writable) return Promise.resolve(true);
    if (this._sttWarming) return this._sttWarming;
    if (fs.existsSync(STT_PY)) {
      this._sttWarming = new Promise((resolve) => {
        const proc = spawn(pythonBin(), [STT_PY], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
        let done = false;
        const finish = (ok) => {
          if (done) return;
          done = true;
          this._sttWarming = null;
          if (ok) {
            this._sttProc = proc;
            this._sttReady = true;
          } else {
            try {
              proc.kill();
            } catch {}
          }
          resolve(ok);
        };
        proc.stderr.on('data', (buf) => {
          if (String(buf).includes('READY')) finish(true);
        });
        proc.on('error', () => finish(false));
        proc.on('exit', () => {
          if (this._sttProc === proc) {
            this._sttProc = null;
            this._sttReady = false;
          }
        });
        setTimeout(() => finish(false), 180000);
      });
      return this._sttWarming;
    }
    return Promise.resolve(false);
  }

  async _warmStt() {
    if (!isModuleEnabled('voice_input')) {
      this._post({ type: 'sttReady', ok: false, engine: 'disabled' });
      return;
    }
    if (!this._hasSttBackend()) {
      this._post({ type: 'sttReady', ok: false, engine: 'none' });
      return;
    }
    this._post({ type: 'sttReady', ok: true, engine: 'python', warming: true });
    const ok = await this._ensureSttWorker();
    this._post({ type: 'sttReady', ok, engine: ok ? 'python' : 'none', warming: false });
  }

  async _transcribeBlob(dataUrl) {
    if (!isModuleEnabled('voice_input')) {
      this._post({ type: 'micState', state: 'idle' });
      this._post({ type: 'error', text: 'Voice input disabled in permissions.' });
      return;
    }
    this._post({ type: 'micState', state: 'transcribing' });
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-ai-stt-'));
    const webm = path.join(tmpDir, 'in.webm');
    const wav = path.join(tmpDir, 'in.wav');
    try {
      const b64 = String(dataUrl || '').split(',')[1] || '';
      fs.writeFileSync(webm, Buffer.from(b64, 'base64'));
      await new Promise((resolve, reject) => {
        execFile(
          'ffmpeg',
          ['-y', '-i', webm, '-ar', '16000', '-ac', '1', wav],
          { timeout: 30000 },
          (err) => (err ? reject(err) : resolve())
        );
      });
      const text = await this._runSttOnWav(wav);
      if (text) this._post({ type: 'voiceText', text: text.trim() });
      else this._post({ type: 'error', text: 'No speech detected — speak 2–3 seconds and try again.' });
    } catch (err) {
      this._post({
        type: 'error',
        text: `Transcription failed: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      this._post({ type: 'micState', state: 'idle' });
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  }

  async _runSttOnWav(wavPath) {
    const ok = await this._ensureSttWorker();
    if (ok && this._sttProc?.stdin?.writable) {
      return new Promise((resolve, reject) => {
        const proc = this._sttProc;
        let buf = '';
        const onData = (c) => {
          buf += String(c);
          const line = buf.split('\n').find((l) => l.trim());
          if (line !== undefined && buf.includes('\n')) {
            cleanup();
            resolve(line.trim());
          }
        };
        const timer = setTimeout(() => {
          cleanup();
          if (buf.trim()) resolve(buf.trim().split('\n')[0]);
          else reject(new Error('STT timeout'));
        }, 120000);
        const cleanup = () => {
          clearTimeout(timer);
          proc.stdout.removeListener('data', onData);
        };
        proc.stdout.on('data', onData);
        proc.stdin.write(`${wavPath}\n`, (err) => {
          if (err) {
            cleanup();
            reject(err);
          }
        });
      });
    }
    return new Promise((resolve, reject) => {
      execFile(
        pythonBin(),
        ['-c', 'import sys; from stt_core import transcribe_file; print(transcribe_file(sys.argv[1]))', wavPath],
        { cwd: P.root, timeout: 120000, maxBuffer: 1024 * 1024, windowsHide: true },
        (err, stdout) => {
          if (err) reject(err);
          else resolve(String(stdout || '').trim());
        }
      );
    });
  }

  async _micToggleFallback() {
    if (this._micRecProc) {
      this._post({ type: 'micState', state: 'transcribing' });
      this._micRecProc.kill('SIGINT');
      return;
    }
    this._micRecFile = path.join(os.tmpdir(), `local-ai-mic-${Date.now()}.wav`);
    this._post({ type: 'micState', state: 'recording', backend: 'pw-record' });
    this._micRecProc = spawn(
      'pw-record',
      ['--rate', '16000', '--channels', '1', this._micRecFile],
      { stdio: 'ignore' }
    );
    this._micRecProc.on('exit', async () => {
      const wav = this._micRecFile;
      this._micRecProc = null;
      this._micRecFile = null;
      if (!wav || !fs.existsSync(wav)) {
        this._post({ type: 'micState', state: 'idle' });
        this._post({ type: 'error', text: 'No audio captured. Click Mic again and speak 2–3 seconds.' });
        return;
      }
      try {
        const stat = fs.statSync(wav);
        if (stat.size < 2000) {
          this._post({ type: 'error', text: 'Recording too short. Speak longer, then click Mic to stop.' });
          return;
        }
        const text = await this._runSttOnWav(wav);
        if (text) this._post({ type: 'voiceText', text: text.trim() });
        else this._post({ type: 'error', text: 'No speech detected — try speaking closer to the mic.' });
      } catch (err) {
        this._post({
          type: 'error',
          text: `Transcription failed: ${err instanceof Error ? err.message : String(err)}`,
        });
      } finally {
        this._post({ type: 'micState', state: 'idle' });
        try {
          fs.unlinkSync(wav);
        } catch {}
      }
    });
  }

  async _extractPdf(msg) {
    const tmp = path.join(os.tmpdir(), `local-ai-pdf-${msg.id}.pdf`);
    try {
      fs.writeFileSync(tmp, Buffer.from(msg.base64, 'base64'));
      const stdout = await new Promise((resolve, reject) => {
        execFile('pdftotext', ['-layout', tmp, '-'], { maxBuffer: 2 * 1024 * 1024 }, (err, out) => {
          if (err) reject(err);
          else resolve(out);
        });
      });
      this._post({ type: 'pdfExtracted', id: msg.id, text: String(stdout).slice(0, 50000) });
    } catch {
      this._post({ type: 'pdfExtracted', id: msg.id, text: '(PDF text extraction failed)' });
    } finally {
      try { fs.unlinkSync(tmp); } catch {}
    }
  }
}

module.exports = { LocalAiAgentProvider };
export {};
