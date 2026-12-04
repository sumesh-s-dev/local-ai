const vscode = require('vscode');
const http = require('http');
const fs = require('fs');
const { exec } = require('child_process');

const { assertModule } = require('./permissions');
const {
  getWorkspaceLabel,
  getPrimaryRoot,
  writeIdeContext,
} = require('./ide-context');
const { LocalAiAgentProvider } = require('./agent-provider');

const { apiUrl, apiParts, mc } = require('./llm-runtime');
const { runServerCtl } = require('./platform');
const nvidiaNim = require('./nvidia-nim');
function activeModelId() {
  return mc().getActiveModelPaths().main;
}
function localUrl() {
  return apiUrl();
}

let statusItem;
let wasReady = false;
let chatProvider;
let lastState = 'off';
let secretStorage = null;

const NVIDIA_SECRET = 'localAi.nvidiaApiKey';

async function getNvidiaApiKey() {
  return nvidiaNim.resolveApiKey(() => secretStorage?.get(NVIDIA_SECRET));
}

function usesNvidiaBackend() {
  try {
    return mc().loadModelConfig().inference?.backend === 'nvidia';
  } catch {
    return false;
  }
}

function checkModelReady() {
  return new Promise((resolve) => {
    if (usesNvidiaBackend()) {
      void getNvidiaApiKey().then((key) => {
        const model = mc().loadModelConfig().inference?.nvidiaModel;
        resolve(Boolean(key && model));
      });
      return;
    }
    const req = http.get(`${localUrl()}/v1/models`, { timeout: 2000 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function getState() {
  const ready = await checkModelReady();
  if (ready) return 'ready';
  try {
    const st = await runServerCtl(['status']);
    if (st === 'ready') return 'ready';
    if (st === 'on') return 'loading';
  } catch {
    /* server-control missing or failed */
  }
  return 'off';
}

function runToggle(args) {
  const sub = args && args[0] === 'off' ? 'off' : 'on';
  return runServerCtl([sub]).then(() => {});
}

async function ensureServerForChat() {
  if (usesNvidiaBackend()) {
    const key = await getNvidiaApiKey();
    if (!key) {
      vscode.window.showWarningMessage(
        'NVIDIA cloud mode: add an API key in Local AI → Settings → Models (build.nvidia.com/settings).'
      );
    }
    return;
  }
  const state = await getState();
  if (state === 'off') {
    await runToggle(['on']);
    await refresh();
  }
}

async function openIdeChat(prompt = null, opts = undefined) {
  const o = opts || {};
  writeIdeContext();
  if (!o.skipPermCheck) {
    const gate = assertModule('ide_bridge');
    if (!gate.ok) {
      vscode.window.showWarningMessage(gate.message);
      return;
    }
  }
  await ensureServerForChat();
  await vscode.commands.executeCommand('localAi.chatView.focus');
  chatProvider?.focus();
  if (prompt) chatProvider?.externalSend(prompt);
}

function getWorkspaceRoot() {
  return getPrimaryRoot();
}

async function refresh() {
  const state = await getState();
  wasReady = state === 'ready';
  lastState = state;
  const label =
    state === 'ready'
      ? '$(sparkle) Local AI: ON'
      : state === 'loading'
        ? '$(sync~spin) Local AI: loading'
        : '$(circle-slash) Local AI: OFF';
  if (statusItem) {
    statusItem.text = label;
    statusItem.tooltip = `Workspace: ${getWorkspaceLabel()}\nClick to open sidebar agent chat.`;
  }
}

function registerChatView(context) {
  chatProvider = new LocalAiAgentProvider({
    getState: () => lastState,
    runToggle,
    refresh,
    secrets: context.secrets,
  });
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('localAi.chatView', chatProvider, {
      webviewOptions: { retainContextWhenHidden: true },
    })
  );
  chatProvider.warmSttEarly();
}

function activate(context) {
  secretStorage = context.secrets;
  try {
    registerChatView(context);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    vscode.window.showErrorMessage(`Local AI failed to load: ${msg}`);
    throw err;
  }
  statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  statusItem.command = 'localAi.openChat';
  statusItem.show();
  context.subscriptions.push(statusItem);

  context.subscriptions.push(
    vscode.commands.registerCommand('localAi.openPermissions', async () => {
      await openIdeChat(undefined, { skipPermCheck: true });
      chatProvider?.openSettings();
    }),
    vscode.commands.registerCommand('localAi.openNative', () => openIdeChat()),
    vscode.commands.registerCommand('localAi.openChat', () => openIdeChat()),
    vscode.commands.registerCommand('localAi.toggle', async () => {
      const state = await getState();
      if (state === 'off') {
        await runToggle(['on']);
        await openIdeChat();
      } else {
        wasReady = false;
        await runToggle(['off']);
      }
      await refresh();
    }),
    vscode.commands.registerCommand('localAi.stop', async () => {
      wasReady = false;
      await runToggle(['off']);
      await refresh();
    }),
    vscode.commands.registerCommand('localAi.explainSelection', () => {
      const ed = vscode.window.activeTextEditor;
      if (!ed) return;
      const rel = vscode.workspace.asRelativePath(ed.document.uri);
      const sel = ed.document.getText(ed.selection);
      openIdeChat(
        `Explain this code from ${rel}:\n\`\`\`${ed.document.languageId}\n${sel}\n\`\`\``
      );
    }),
    vscode.commands.registerCommand('localAi.fixSelection', () => {
      const ed = vscode.window.activeTextEditor;
      if (!ed) return;
      const rel = vscode.workspace.asRelativePath(ed.document.uri);
      const sel = ed.document.getText(ed.selection);
      openIdeChat(
        `Review and fix this code in ${rel}:\n\`\`\`${ed.document.languageId}\n${sel}\n\`\`\``
      );
    }),
    vscode.commands.registerCommand('localAi.fixDiagnostics', () => {
      const ed = vscode.window.activeTextEditor;
      const rel = ed ? vscode.workspace.asRelativePath(ed.document.uri) : '';
      openIdeChat(`Help fix diagnostics${rel ? ` in ${rel}` : ''} in this workspace.`);
    }),
    vscode.commands.registerCommand('localAi.reviewChanges', async () => {
      await openIdeChat();
      await chatProvider?.reviewSessionChanges();
    }),
    vscode.commands.registerCommand('localAi.generateCommit', async () => {
      const gate = assertModule('read_search');
      if (!gate.ok) {
        vscode.window.showWarningMessage(gate.message);
        return;
      }
      const root = getWorkspaceRoot();
      if (!root) return;
      const ready = await checkModelReady();
      if (!ready) {
        vscode.window.showWarningMessage('Start Local AI first (toggle ON).');
        return;
      }
      exec('git diff --cached || git diff', { cwd: root, timeout: 5000 }, (_, stdout) => {
        const diff = (stdout || '').trim().slice(0, 6000);
        if (!diff) {
          vscode.window.showInformationMessage('No git changes found.');
          return;
        }
        const body = JSON.stringify({
          model: activeModelId(),
          messages: [
            {
              role: 'system',
              content:
                'Write a concise conventional git commit message (1 line, <=72 chars, no quotes).',
            },
            { role: 'user', content: diff },
          ],
          chat_template_kwargs: { enable_thinking: false },
          max_tokens: 64,
          temperature: 0.3,
        });
        const { host, port } = apiParts();
        const req = http.request(
          {
            hostname: host,
            port,
            path: '/v1/chat/completions',
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
          },
          (res) => {
            let data = '';
            res.on('data', (c) => { data += c; });
            res.on('end', () => {
              try {
                const msg =
                  JSON.parse(data).choices?.[0]?.message?.content?.trim().split('\n')[0] || '';
                if (msg) {
                  vscode.env.clipboard.writeText(msg);
                  vscode.window.showInformationMessage('Commit message copied: ' + msg);
                }
              } catch {}
            });
          }
        );
        req.write(body);
        req.end();
      });
    })
  );

  writeIdeContext();
  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      writeIdeContext();
    })
  );
  refresh();
  const timer = setInterval(refresh, 4000);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
}

function deactivate() {}

module.exports = { activate, deactivate };
export {};
