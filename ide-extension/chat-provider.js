const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { writeIdeContext, getWorkspaceLabel } = require('./ide-context');

const MODEL_ID =
  '/home/knight/llm/models/Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf';

class LocalAiChatProvider {
  constructor(getServerState) {
    this._view = null;
    this._history = [];
    this._getServerState = getServerState;
    this._activeReq = null;
    this._aborted = false;
  }

  resolveWebviewView(webviewView) {
    this._view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.file(path.join(__dirname, 'webview'))],
    };
    const htmlPath = path.join(__dirname, 'webview', 'chat.html');
    webviewView.webview.html = fs.readFileSync(htmlPath, 'utf8');

    webviewView.webview.onDidReceiveMessage((msg) => {
      if (msg.type === 'chatReady') this._pushContext();
      else if (msg.type === 'chatSend') this._runTurn(String(msg.text || ''));
      else if (msg.type === 'chatStop') this._abort();
    });
  }

  _post(payload) {
    this._view?.webview.postMessage(payload);
  }

  _pushContext() {
    writeIdeContext();
    const server = this._getServerState();
    this._post({
      type: 'context',
      workspace: getWorkspaceLabel(),
      server,
    });
  }

  focus() {
    if (this._view) {
      this._view.show?.(true);
      this._pushContext();
    }
  }

  externalSend(text) {
    this.focus();
    this._post({ type: 'externalSend', text });
  }

  _abort() {
    this._aborted = true;
    if (this._activeReq) {
      this._activeReq.destroy();
      this._activeReq = null;
    }
    this._post({ type: 'chatDone', error: null });
  }

  _runTurn(text) {
    if (!text.trim()) return;
    writeIdeContext();
    const ctxPath = '/home/knight/llm/ide-context.json';
    let prefix = '';
    try {
      const j = JSON.parse(fs.readFileSync(ctxPath, 'utf8'));
      if (j.primaryRoot) {
        prefix = `[IDE workspace: ${j.primaryRoot}]`;
        if (j.activeRelative) prefix += `\n[Active file: ${j.activeRelative}]`;
        prefix += '\n\n';
      }
    } catch {}
    const userContent = prefix + text;
    this._history.push({ role: 'user', content: userContent });
  if (this._history.length > 40) this._history.splice(0, this._history.length - 40);

    const body = JSON.stringify({
      model: MODEL_ID,
      messages: this._history,
      stream: true,
      cache_prompt: true,
      chat_template_kwargs: { enable_thinking: false },
      temperature: 0.7,
      top_p: 0.85,
      max_tokens: 4096,
    });

    this._aborted = false;
    let content = '';
    let buffer = '';

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: 8081,
        path: '/v1/chat/completions',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res) => {
        if (res.statusCode && res.statusCode >= 400) {
          let errBody = '';
          res.on('data', (c) => { errBody += c; });
          res.on('end', () => {
            this._activeReq = null;
            this._post({ type: 'chatDone', error: `HTTP ${res.statusCode}` });
          });
          return;
        }
        res.on('data', (chunk) => {
          if (this._aborted) return;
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
              if (delta.reasoning_content) {
                this._post({ type: 'chatDelta', reasoning: delta.reasoning_content });
              }
              if (delta.content) {
                content += delta.content;
                this._post({ type: 'chatDelta', content: delta.content });
              }
            } catch {}
          }
        });
        res.on('end', () => {
          this._activeReq = null;
          if (content.trim()) {
            this._history.push({ role: 'assistant', content });
          }
          this._post({ type: 'chatDone', error: this._aborted ? null : null });
        });
      }
    );
    req.on('error', (err) => {
      this._activeReq = null;
      this._post({
        type: 'chatDone',
        error: 'Cannot reach llama-server :8081 — turn model ON in the hub.',
      });
    });
    this._activeReq = req;
    req.write(body);
    req.end();
  }
}

module.exports = { LocalAiChatProvider };