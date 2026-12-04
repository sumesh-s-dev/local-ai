const fs = require('fs');
const path = require('path');
const { exec, execFileSync, spawn } = require('child_process');
const { isModuleEnabled } = require('./permissions');

const { paths } = require('./llm-runtime');
const WA_CONTACTS_FILE = paths().wa;

function loadWaContacts() {
  try {
    const raw = JSON.parse(fs.readFileSync(WA_CONTACTS_FILE, 'utf8'));
    if (raw.contacts && typeof raw.contacts === 'object') return raw.contacts;
    return {};
  } catch {
    return {};
  }
}

function resolveWaContact(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  const contacts = loadWaContacts();
  for (const [k, v] of Object.entries(contacts)) {
    if (k.startsWith('_')) continue;
    if (String(k).trim().toLowerCase() === q) return String(v);
  }
  for (const [k, v] of Object.entries(contacts)) {
    if (k.startsWith('_')) continue;
    const kl = String(k).trim().toLowerCase();
    if (kl.includes(q) || q.includes(kl)) return String(v);
  }
  return null;
}

function normalizePhone(phone) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  return digits;
}

function openUrlInBrowser(url, preferChrome) {
  const u = String(url);
  if (!/^https?:\/\//i.test(u)) return 'Error: URL must start with http:// or https://';
  if (preferChrome) {
    for (const bin of ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser']) {
      try {
        execFileSync('which', [bin], { stdio: 'ignore' });
        const child = spawn(bin, [u], { detached: true, stdio: 'ignore' });
        child.unref();
        return `Opened in ${bin}`;
      } catch {
        /* try next */
      }
    }
  }
  const child = spawn('xdg-open', [u], { detached: true, stdio: 'ignore' });
  child.unref();
  return preferChrome ? 'Opened in default browser (Chrome not found)' : 'Opened in browser';
}

const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  'dist',
  'build',
  '.venv',
  '__pycache__',
  '.turbo',
  'vendor',
  'blog',
  'wordpress',
]);

function resolvePath(root, targetPath) {
  if (!targetPath || targetPath === '.') return root || process.cwd();
  if (path.isAbsolute(targetPath)) return path.resolve(targetPath);
  return path.resolve(root || process.cwd(), targetPath);
}

const TOOL_DEFS = [
  {
    type: 'function',
    function: {
      name: 'list_files',
      description: 'List files and directories (relative to workspace or absolute path).',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Directory path (default ".")' },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Read a file with line numbers.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'File path' },
          start_line: { type: 'integer', description: '1-based start line (default 1)' },
          end_line: { type: 'integer', description: '1-based end line (default 250)' },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_code',
      description: 'Search for text or pattern across files.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Text or pattern to search for' },
          path: { type: 'string', description: 'Optional directory/file path (default ".")' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'edit_file',
      description:
        'Replace text in an existing file (first match). Line endings CRLF/LF are normalized automatically; do not include read_file line-number prefixes in target.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'File path' },
          target: { type: 'string', description: 'Exact existing text to replace' },
          replacement: { type: 'string', description: 'New text' },
        },
        required: ['path', 'target', 'replacement'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description: 'Create a new file or overwrite an existing file with content.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'File path' },
          content: { type: 'string', description: 'Full file content' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_command',
      description: 'Run any shell command in the workspace root (tests, builds, git, scripts, etc.).',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Shell command to execute' },
        },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_diagnostics',
      description: 'Get live IDE errors and warnings (Problems panel) for the workspace or a specific file.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Optional relative file path' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_browser',
      description:
        'Open an HTTP/HTTPS URL in the browser. Use browser=chrome when the user asks for Chrome.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'http:// or https:// URL to open' },
          browser: {
            type: 'string',
            enum: ['default', 'chrome'],
            description: 'Prefer Google Chrome when set to chrome',
          },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_whatsapp',
      description:
        'Open WhatsApp (Chrome or default browser) with a prefilled outbound message via wa.me. Resolve contact names from /home/knight/llm/whatsapp-contacts.json. User must tap Send in WhatsApp; you cannot auto-send inside their logged-in session.',
      parameters: {
        type: 'object',
        properties: {
          message: { type: 'string', description: 'Message body to prefill' },
          contact: { type: 'string', description: 'Contact label from whatsapp-contacts.json' },
          phone: { type: 'string', description: 'E.164 phone if contact not in file (digits, optional +)' },
          browser: {
            type: 'string',
            enum: ['default', 'chrome'],
            description: 'Use chrome when user asked to open Chrome',
          },
          also_open_web: {
            type: 'boolean',
            description: 'If true, also open https://web.whatsapp.com (default false)',
          },
        },
        required: ['message'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetch_url',
      description: 'Fetch text/HTML/JSON from an HTTP or HTTPS URL (e.g. localhost or docs).',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string', description: 'http:// or https:// URL' } },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_file',
      description: 'Open a file in the IDE editor (optionally jumping to a line number).',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'File path' },
          line: { type: 'integer', description: 'Optional 1-based line number' },
        },
        required: ['path'],
      },
    },
  },
];

function isMutatingTool(name) {
  return name === 'edit_file' || name === 'write_file' || name === 'run_command';
}

function replaceOnce(haystack, needle, repl) {
  if (!needle) return null;
  const i = haystack.indexOf(needle);
  if (i < 0) return null;
  return haystack.slice(0, i) + repl + haystack.slice(i + needle.length);
}

/** Apply edit despite CRLF vs LF mismatches between model output and disk. */
function applyFileEdit(raw, target, replacement) {
  const t = String(target ?? '');
  const r = String(replacement ?? '');
  if (!t) return { ok: false, reason: 'empty target' };

  const tries = [
    { needle: t, repl: r, mode: 'exact' },
    { needle: t.replace(/\n/g, '\r\n'), repl: r.replace(/\n/g, '\r\n'), mode: 'crlf' },
    { needle: t.replace(/\r\n/g, '\n'), repl: r.replace(/\r\n/g, '\n'), mode: 'lf' },
  ];
  for (const { needle, repl, mode } of tries) {
    const out = replaceOnce(raw, needle, repl);
    if (out != null) return { ok: true, out, mode };
  }

  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const rawN = raw.replace(/\r\n/g, '\n');
  const tN = t.replace(/\r\n/g, '\n');
  const rN = r.replace(/\r\n/g, '\n');
  const outN = replaceOnce(rawN, tN, rN);
  if (outN != null) {
    const out = eol === '\r\n' ? outN.replace(/\n/g, '\r\n') : outN;
    return { ok: true, out, mode: 'normalized-eol' };
  }

  return { ok: false, reason: 'target not found' };
}

function assertToolPerm(name) {
  if (name === 'list_files' || name === 'read_file' || name === 'search_code' || name === 'open_file' || name === 'get_diagnostics') {
    if (!isModuleEnabled('read_search')) return 'Permission denied: Read & search is disabled.';
  } else if (name === 'edit_file' || name === 'write_file') {
    if (!isModuleEnabled('write_edit')) return 'Permission denied: Edit & write is disabled.';
  } else if (name === 'run_command') {
    if (!isModuleEnabled('run_shell')) return 'Permission denied: Run commands is disabled.';
  } else if (name === 'fetch_url') {
    if (!isModuleEnabled('network_fetch')) return 'Permission denied: Network fetch is disabled.';
  }
  return null;
}

async function executeTool(name, args, root, vscode, toolCtx) {
  const denied = assertToolPerm(name);
  if (denied) return denied;
  if (name === 'list_files') {
    const dir = resolvePath(root, args.path || '.');
    const out = [];
    function walk(cur, depth) {
      if (out.length >= 60 || depth > 3) return;
      let entries;
      try {
        entries = fs.readdirSync(cur, { withFileTypes: true });
      } catch {
        return;
      }
      entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
      for (const ent of entries) {
        if (out.length >= 60) break;
        if (ent.name.startsWith('.') && ent.name !== '.') continue;
        if (IGNORE_DIRS.has(ent.name)) continue;
        const full = path.join(cur, ent.name);
        const rel = root && full.startsWith(root) ? path.relative(root, full) : full;
        if (ent.isDirectory()) {
          out.push(rel + '/');
          walk(full, depth + 1);
        } else {
          out.push(rel);
        }
      }
    }
    walk(dir, 0);
    return out.length ? out.join('\n') : '(empty directory)';
  }

  if (name === 'read_file') {
    const file = resolvePath(root, args.path);
    const raw = fs.readFileSync(file, 'utf8');
    const lines = raw.split('\n');
    const start = Math.max(1, Number(args.start_line) || 1);
    const end = Math.min(lines.length, Number(args.end_line) || start + 249);
    const slice = lines.slice(start - 1, end).map((l, idx) => `${start + idx}: ${l}`);
    const text = slice.join('\n').slice(0, 9000);
    return `File: ${args.path} (lines ${start}-${end} of ${lines.length})\n${text}`;
  }

  if (name === 'search_code') {
    const sub = resolvePath(root, args.path || '.');
    const q = String(args.query || '');
    return new Promise((resolve) => {
      const cmd = `rg -n --max-count 50 --glob '!node_modules' --glob '!.git' --glob '!.next' --glob '!dist' -F -- ${JSON.stringify(q)} ${JSON.stringify(sub)}`;
      exec(cmd, { cwd: root || process.cwd(), timeout: 10000, maxBuffer: 1024 * 512 }, (err, stdout, stderr) => {
        if (stdout && stdout.trim()) {
          const relOut = stdout
            .trim()
            .split('\n')
            .slice(0, 50)
            .map((line) => (root && line.startsWith(root + '/') ? line.slice(root.length + 1) : line))
            .join('\n');
          resolve(relOut.slice(0, 9000));
        } else if (err && err.code === 1) {
          resolve('No matches found.');
        } else {
          resolve(stderr ? `Search error: ${stderr.slice(0, 500)}` : 'No matches found.');
        }
      });
    });
  }

  if (name === 'edit_file') {
    const file = resolvePath(root, args.path);
    const raw = fs.readFileSync(file, 'utf8');
    const applied = applyFileEdit(raw, args.target, args.replacement);
    if (!applied.ok) {
      return `Error: target string not found in ${args.path} (check whitespace and do not include read_file line numbers). Use read_file again or write_file for a full rewrite.`;
    }
    fs.writeFileSync(file, applied.out, 'utf8');
    const modeNote = applied.mode === 'exact' ? '' : ` (${applied.mode} line endings)`;
    return `Edited ${args.path} successfully.${modeNote}`;
  }

  if (name === 'write_file') {
    const file = resolvePath(root, args.path);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, String(args.content ?? ''), 'utf8');
    return `Wrote ${args.path} (${String(args.content ?? '').length} chars).`;
  }

  if (name === 'run_command') {
    const cmd = String(args.command || '');
    const cwd = root || process.cwd();
    return new Promise((resolve) => {
      const child = spawn(cmd, { cwd, shell: true, env: process.env });
      if (toolCtx?.registerExec) toolCtx.registerExec(child);
      let stdout = '';
      let stderr = '';
      let settled = false;
      const finish = (text) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(text);
      };
      child.stdout?.on('data', (c) => {
        stdout += c.toString();
        if (stdout.length > 2 * 1024 * 1024) stdout = stdout.slice(-2 * 1024 * 1024);
      });
      child.stderr?.on('data', (c) => {
        stderr += c.toString();
        if (stderr.length > 512 * 1024) stderr = stderr.slice(-512 * 1024);
      });
      const timer = setTimeout(() => {
        try {
          child.kill('SIGTERM');
        } catch {}
        const out = (stdout + stderr).trim();
        finish(`Exit code: timeout\n${out.slice(0, 8000) || '(no output)'}`);
      }, 120000);
      child.on('close', (code, signal) => {
        if (toolCtx?.aborted && (signal === 'SIGTERM' || signal === 'SIGKILL')) {
          finish('Stopped by user.');
          return;
        }
        const out = ((stdout || '') + (stderr ? `\n[stderr]\n${stderr}` : '')).trim();
        finish(`Exit code: ${code ?? (signal ? 1 : 0)}\n${out.slice(0, 8000) || '(no output)'}`);
      });
      child.on('error', (err) => {
        finish(`Exit code: 1\n${err.message}`);
      });
    });
  }

  if (name === 'get_diagnostics' && vscode) {
    const all = vscode.languages.getDiagnostics();
    const filterPath = args.path ? resolvePath(root, args.path) : null;
    const lines = [];
    for (const [uri, diags] of all) {
      if (!diags.length) continue;
      if (filterPath && uri.fsPath !== filterPath) continue;
      const rel = root && uri.fsPath.startsWith(root) ? path.relative(root, uri.fsPath) : uri.fsPath;
      for (const d of diags) {
        const sev = d.severity === 0 ? 'Error' : d.severity === 1 ? 'Warning' : 'Info';
        lines.push(`${rel}:${d.range.start.line + 1} [${sev}] ${d.message}`);
        if (lines.length >= 60) break;
      }
      if (lines.length >= 60) break;
    }
    return lines.length ? lines.join('\n') : 'No diagnostics (0 errors/warnings).';
  }

  if (name === 'open_browser') {
    const u = String(args.url || '');
    const preferChrome = String(args.browser || '').toLowerCase() === 'chrome';
    const how = openUrlInBrowser(u, preferChrome);
    if (how.startsWith('Error:')) return how;
    return `${how}: ${u}`;
  }

  if (name === 'open_whatsapp') {
    const message = String(args.message || '');
    if (!message.trim()) return 'Error: message is required';
    let phone = normalizePhone(args.phone);
    if (!phone && args.contact) {
      const resolved = resolveWaContact(args.contact);
      if (!resolved) {
        return (
          `No phone for contact "${args.contact}". Add it to ${WA_CONTACTS_FILE} ` +
          '(e.g. "vishnu mca": "919876543210")'
        );
      }
      phone = normalizePhone(resolved);
    }
    if (!phone) {
      return 'Error: provide phone or contact name listed in whatsapp-contacts.json';
    }
    const preferChrome = String(args.browser || 'chrome').toLowerCase() !== 'default';
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    const how = openUrlInBrowser(url, preferChrome);
    if (how.startsWith('Error:')) return how;
    if (args.also_open_web) openUrlInBrowser('https://web.whatsapp.com', preferChrome);
    return (
      `${how}. WhatsApp chat to +${phone} with message prefilled. ` +
      'User must press Send (login via QR if web/app asks).'
    );
  }

  if (name === 'fetch_url') {
    const u = String(args.url || '');
    if (!/^https?:\/\//i.test(u)) return 'Error: URL must start with http:// or https://';
    const mod = u.startsWith('https') ? require('https') : require('http');
    return new Promise((resolve) => {
      const req = mod.get(u, { timeout: 10000 }, (res) => {
        let data = '';
        res.on('data', (c) => { if (data.length < 12000) data += c.toString('utf8'); });
        res.on('end', () => resolve(`HTTP ${res.statusCode}\n${data.slice(0, 8000)}`));
      });
      req.on('error', (err) => resolve(`Fetch error: ${err.message}`));
      req.on('timeout', () => { req.destroy(); resolve('Fetch timeout.'); });
    });
  }

  if (name === 'open_file' && vscode) {
    const file = resolvePath(root, args.path);
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
    const ed = await vscode.window.showTextDocument(doc, { preview: false });
    if (args.line) {
      const pos = new vscode.Position(Math.max(0, Number(args.line) - 1), 0);
      ed.selection = new vscode.Selection(pos, pos);
      ed.revealRange(new vscode.Range(pos, pos));
    }
    return `Opened ${args.path} in editor.`;
  }

  return `Unknown tool: ${name}`;
}

module.exports = { TOOL_DEFS, isMutatingTool, executeTool };
