// @ts-nocheck
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { post } from './vscode';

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

const SLASH_CMDS = [
  { label: '/explain', desc: 'Explain @file' },
  { label: '/fix', desc: 'Fix using @problems' },
  { label: '/compact', desc: 'Shrink history' },
  { label: '/clear', desc: 'New chat' },
];

const AT_BUILTINS = [
  { label: '@file', desc: 'Open editor file' },
  { label: '@problems', desc: 'Diagnostics' },
  { label: '@diff', desc: 'Git diff' },
  { label: '@git', desc: 'Git status' },
];

const PERF_PRESETS = {
  context: {
    effort: 'medium',
    temperature: 0.6,
    maxTokens: 2048,
    think: true,
    title: 'Max context',
    desc: 'Most paste/history headroom · agent · thinking on',
  },
  fast: {
    effort: 'fast',
    temperature: 0.55,
    maxTokens: 1536,
    think: false,
    title: 'Fast',
    desc: 'Short replies · thinking off · chat & images',
  },
  medium: {
    effort: 'medium',
    temperature: 0.6,
    maxTokens: 3072,
    think: true,
    title: 'Balanced',
    desc: 'Default agent · thinking on · ~26 tok/s on your GPU',
  },
  max: {
    effort: 'max',
    temperature: 0.65,
    maxTokens: 6144,
    think: true,
    title: 'Deep',
    desc: 'Longer replies · multi-tool tasks · uses more ctx for output',
  },
};

function matchPerfPreset(settings) {
  if (!settings) return '';
  for (const [key, p] of Object.entries(PERF_PRESETS)) {
    if (
      settings.effort === p.effort &&
      settings.maxTokens === p.maxTokens &&
      settings.temperature === p.temperature &&
      settings.think === p.think
    ) {
      return key;
    }
  }
  return '';
}

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function timeAgo(ts) {
  if (!ts) return '';
  const sec = Math.floor((Date.now() - ts) / 1000);
  if (sec < 45) return 'just now';
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  if (sec < 86400 * 14) return `${Math.floor(sec / 86400)}d ago`;
  return new Date(ts).toLocaleDateString();
}

const ICON = 14;

function IconPlus() {
  return (
    <svg className="crumb-icon-svg" viewBox="0 0 16 16" width={ICON} height={ICON} aria-hidden>
      <path
        d="M8 3.5v9M3.5 8h9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconAttach() {
  return (
    <svg className="crumb-icon-svg" viewBox="0 0 16 16" width={ICON} height={ICON} aria-hidden>
      <path
        d="M5.2 10.3l4.6-4.6a1.65 1.65 0 1 1 2.35 2.35l-4.95 4.95a2.65 2.65 0 1 1-3.75-3.75l5.25-5.25"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconMic() {
  return (
    <svg className="crumb-icon-svg" viewBox="0 0 16 16" width={ICON} height={ICON} aria-hidden>
      <rect
        x="6"
        y="3"
        width="4"
        height="6.5"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.15"
      />
      <path
        d="M4.5 8.5a3.5 3.5 0 0 0 7 0M8 12v1.5M6 13.5h4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconRecStop() {
  return (
    <svg className="crumb-icon-svg" viewBox="0 0 16 16" width={ICON} height={ICON} aria-hidden>
      <rect x="5" y="5" width="6" height="6" rx="0.75" fill="currentColor" />
    </svg>
  );
}

function IconSettings() {
  return (
    <svg
      className="crumb-icon-svg"
      viewBox="0 0 16 16"
      width={ICON}
      height={ICON}
      fill="currentColor"
      aria-hidden
    >
      <path d="M7.99997 6C6.89497 6 5.99997 6.895 5.99997 8C5.99997 9.105 6.89497 10 7.99997 10C9.10497 10 9.99997 9.105 9.99997 8C9.99997 6.895 9.10497 6 7.99997 6ZM7.99997 9C7.44797 9 6.99997 8.552 6.99997 8C6.99997 7.448 7.44797 7 7.99997 7C8.55197 7 8.99997 7.448 8.99997 8C8.99997 8.552 8.55197 9 7.99997 9ZM14.565 9.715L13.279 8.628C13.245 8.599 13.213 8.567 13.184 8.533C12.888 8.186 12.931 7.667 13.279 7.372L14.565 6.285C14.693 6.177 14.742 6.003 14.691 5.844C14.386 4.903 13.882 4.04 13.219 3.308C13.139 3.22 13.027 3.172 12.912 3.172C12.865 3.172 12.818 3.18 12.773 3.196L11.186 3.761C11.144 3.776 11.1 3.788 11.056 3.796C11.006 3.805 10.956 3.81 10.907 3.81C10.515 3.81 10.167 3.532 10.094 3.134L9.79097 1.482C9.76097 1.318 9.63397 1.188 9.46997 1.153C8.98997 1.051 8.49897 1 8.00097 1C7.50297 1 7.01097 1.052 6.53097 1.153C6.36697 1.188 6.23997 1.318 6.20997 1.482L5.90797 3.134C5.89997 3.178 5.88797 3.221 5.87297 3.263C5.75197 3.6 5.43397 3.81 5.09397 3.81C5.00197 3.81 4.90797 3.794 4.81597 3.762L3.22897 3.197C3.18397 3.181 3.13597 3.173 3.08997 3.173C2.97497 3.173 2.86297 3.221 2.78297 3.309C2.11897 4.041 1.61597 4.904 1.30997 5.845C1.25797 6.004 1.30797 6.178 1.43597 6.286L2.72197 7.373C2.75597 7.402 2.78797 7.434 2.81697 7.468C3.11297 7.815 3.06997 8.334 2.72197 8.629L1.43597 9.716C1.30797 9.824 1.25897 9.998 1.30997 10.157C1.61497 11.098 2.11897 11.961 2.78297 12.693C2.86297 12.781 2.97497 12.829 3.08997 12.829C3.13697 12.829 3.18397 12.821 3.22897 12.805L4.81597 12.24C4.85797 12.225 4.90197 12.213 4.94597 12.205C4.99597 12.196 5.04597 12.192 5.09497 12.192C5.48697 12.192 5.83497 12.47 5.90797 12.868L6.20997 14.52C6.23997 14.684 6.36697 14.814 6.53097 14.849C7.01097 14.951 7.50297 15.002 8.00097 15.002C8.49897 15.002 8.99097 14.95 9.46997 14.849C9.63397 14.814 9.76097 14.684 9.79097 14.52L10.094 12.868C10.102 12.824 10.114 12.781 10.129 12.739C10.25 12.402 10.568 12.192 10.908 12.192C11 12.192 11.094 12.208 11.186 12.24L12.772 12.805C12.818 12.821 12.865 12.829 12.911 12.829C13.026 12.829 13.138 12.781 13.218 12.693C13.882 11.961 14.385 11.098 14.69 10.157C14.742 9.998 14.692 9.824 14.564 9.716L14.565 9.715ZM12.728 11.726L11.521 11.296C11.323 11.226 11.117 11.19 10.908 11.19C10.139 11.19 9.44697 11.676 9.18797 12.399C9.15397 12.492 9.12897 12.588 9.11097 12.686L8.88097 13.937C8.59097 13.979 8.29597 14 8.00097 14C7.70597 14 7.41097 13.979 7.11997 13.936L6.89097 12.685C6.73197 11.818 5.97697 11.189 5.09497 11.189C4.98697 11.189 4.87697 11.199 4.76597 11.219C4.66897 11.237 4.57397 11.262 4.47997 11.295L3.27297 11.725C2.90497 11.264 2.61097 10.759 2.39397 10.214L3.36797 9.391C3.74097 9.076 3.96797 8.634 4.00797 8.148C4.04797 7.662 3.89497 7.19 3.57797 6.818C3.51397 6.743 3.44297 6.672 3.36797 6.608L2.39397 5.785C2.61097 5.24 2.90497 4.734 3.27297 4.274L4.47997 4.704C4.67797 4.774 4.88397 4.81 5.09397 4.81C5.86297 4.81 6.55497 4.324 6.81397 3.601C6.84797 3.507 6.87297 3.411 6.89097 3.314L7.11997 2.063C7.41097 2.021 7.70597 1.999 8.00097 1.999C8.29597 1.999 8.59097 2.02 8.88097 2.062L9.10997 3.313C9.26897 4.18 10.024 4.809 10.906 4.809C11.014 4.809 11.124 4.799 11.234 4.779C11.331 4.761 11.427 4.736 11.521 4.703L12.728 4.273C13.096 4.733 13.39 5.239 13.607 5.784L12.634 6.607C12.261 6.922 12.033 7.364 11.994 7.85C11.954 8.336 12.107 8.809 12.424 9.18C12.489 9.256 12.559 9.326 12.635 9.39L13.609 10.213C13.392 10.758 13.098 11.264 12.73 11.724L12.728 11.726Z" />
    </svg>
  );
}

function IconSendUp() {
  return (
    <svg className="crumb-icon-svg" viewBox="0 0 16 16" width={ICON} height={ICON} aria-hidden>
      <path
        d="M8 3.25 4.25 9.25H7v3.5h2V9.25h2.75L8 3.25z"
        fill="currentColor"
      />
    </svg>
  );
}

function IconChatHistory() {
  return (
    <svg className="crumb-icon-svg" viewBox="0 0 16 16" width={ICON} height={ICON} aria-hidden>
      <rect
        x="2.5"
        y="3"
        width="11"
        height="10"
        rx="1"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
      />
      <rect x="3.5" y="4" width="3.5" height="8" fill="currentColor" opacity="0.42" />
      <rect x="8" y="4" width="4.5" height="8" fill="currentColor" opacity="0.92" />
    </svg>
  );
}

function toolDisplayText(it) {
  const label = String(it.label || '').trim();
  const out = String(it.output || it.status || 'done').trim();
  if (it.name === 'edit_file' || it.name === 'write_file') return label || out;
  if (!label) return out;
  if (!out || out === label || label.includes(out) || out.includes(label)) return label;
  return `${label} · ${out}`;
}

/** Merge consecutive tool rows so the feed does not become an endless log list. */
function fileChangesFromItems(items) {
  const map = new Map();
  for (const it of items || []) {
    if (it.kind !== 'file_edit' || it.status !== 'ok' || !it.path) continue;
    const prev = map.get(it.path) || { path: it.path, added: 0, removed: 0 };
    prev.added += (it.added || []).length;
    prev.removed += (it.removed || []).length;
    map.set(it.path, prev);
  }
  return [...map.values()];
}

function isMmprojName(file) {
  const b = String(file || '').toLowerCase();
  return b.startsWith('mmproj') || b.includes('mmproj-');
}

function guessMmprojForMain(mainFile, installedMmproj) {
  if (!mainFile || !installedMmproj?.length) return '';
  const key = String(mainFile).replace(/\.gguf$/i, '').slice(0, 16).toLowerCase();
  const hit =
    installedMmproj.find((m) => m.file.toLowerCase().includes(key.slice(0, 10))) ||
    installedMmproj.find((m) => /qwen3/.test(m.file) && /qwen3/.test(mainFile));
  return hit?.file || installedMmproj[0]?.file || '';
}

function shortModelName(file) {
  if (!file) return 'Models';
  return String(file)
    .replace(/\.gguf$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim()
    .slice(0, 32);
}

function serverMetaForFile(file, serverModels) {
  return (serverModels || []).find((m) => m.file === file);
}

function formatParamCount(n) {
  const v = Number(n) || 0;
  if (!v) return '';
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B params`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(0)}M params`;
  return `${v} params`;
}

function formatBytesShort(n) {
  const v = Number(n) || 0;
  if (!v) return '';
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)} GB`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)} MB`;
  return `${v} B`;
}

function fileBaseName(p) {
  const s = String(p || '');
  const i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
  return i >= 0 ? s.slice(i + 1) : s;
}

function chunkFeedItems(items) {
  const blocks = [];
  let toolBuf = [];
  const flushTools = () => {
    if (!toolBuf.length) return;
    blocks.push({ kind: 'tool_group', tools: toolBuf });
    toolBuf = [];
  };
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.kind === 'tool') {
      const next = items[i + 1];
      if (
        (it.name === 'edit_file' || it.name === 'write_file') &&
        next?.kind === 'file_edit'
      ) {
        continue;
      }
      toolBuf.push({ ...it, _i: i });
      continue;
    }
    if (it.kind === 'file_edit') {
      flushTools();
      const edits = [{ ...it, _i: i }];
      while (items[i + 1]?.kind === 'file_edit') {
        i += 1;
        edits.push({ ...items[i], _i: i });
      }
      if (edits.length === 1) {
        blocks.push(edits[0]);
      } else {
        blocks.push({ kind: 'file_edit_group', edits, _i: edits[0]._i });
      }
      continue;
    }
    flushTools();
    blocks.push({ ...it, _i: i });
  }
  flushTools();
  return blocks;
}

function ToolTraceLine({ it }) {
  const text = toolDisplayText(it);
  return (
    <div
      className={`tool-trace-line${it.status === 'error' ? ' is-error' : ''}${it.status === 'cancelled' ? ' is-muted' : ''}`}
      title={text}
    >
      {text}
    </div>
  );
}

function FileEditCard({ it, onReview }) {
  const base = fileBaseName(it.path);
  const addN = (it.added || []).length;
  const remN = (it.removed || []).length;
  return (
    <div className="file-edit-card">
      <button type="button" className="file-edit-head" onClick={() => onReview(it.path)} title={it.path}>
        <span className="file-edit-name">{base}</span>
        <span className="file-edit-stats">
          {addN ? <span className="fc-add">+{addN}</span> : null}
          {remN ? <span className="fc-del">-{remN}</span> : null}
        </span>
        <span className="file-edit-open">Review</span>
      </button>
      <div className="file-edit-diff">
        {(it.removed || []).map((line, i) => (
          <div key={`r-${i}`} className="file-edit-line file-edit-line-del">
            <span className="file-edit-gutter">-</span>
            <span>{line || ' '}</span>
          </div>
        ))}
        {(it.added || []).map((line, i) => (
          <div key={`a-${i}`} className="file-edit-line file-edit-line-add">
            <span className="file-edit-gutter">+</span>
            <span>{line || ' '}</span>
          </div>
        ))}
        {it.truncated ? <div className="file-edit-more">… diff truncated</div> : null}
      </div>
    </div>
  );
}

function FileEditGroup({ edits, onReview }) {
  const path = edits[0]?.path;
  const base = fileBaseName(path);
  let addN = 0;
  let remN = 0;
  for (const e of edits) {
    addN += (e.added || []).length;
    remN += (e.removed || []).length;
  }
  return (
    <div className="file-edit-card file-edit-card-group">
      <button type="button" className="file-edit-head" onClick={() => onReview(path)} title={path}>
        <span className="file-edit-name">{base}</span>
        <span className="file-edit-stats">
          {addN ? <span className="fc-add">+{addN}</span> : null}
          {remN ? <span className="fc-del">-{remN}</span> : null}
        </span>
        <span className="file-edit-open">Review</span>
      </button>
      {edits.map((it, gi) => (
        <div key={it._i ?? gi} className={gi > 0 ? 'file-edit-hunk' : undefined}>
          <div className="file-edit-diff">
            {(it.removed || []).map((line, i) => (
              <div key={`r-${gi}-${i}`} className="file-edit-line file-edit-line-del">
                <span className="file-edit-gutter">-</span>
                <span>{line || ' '}</span>
              </div>
            ))}
            {(it.added || []).map((line, i) => (
              <div key={`a-${gi}-${i}`} className="file-edit-line file-edit-line-add">
                <span className="file-edit-gutter">+</span>
                <span>{line || ' '}</span>
              </div>
            ))}
            {it.truncated ? <div className="file-edit-more">… diff truncated</div> : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function ToolActivityGroup({ tools, defaultOpen }) {
  const last = tools[tools.length - 1];
  const preview = last ? toolDisplayText(last) : '';
  return (
    <details className="tool-activity" open={defaultOpen}>
      <summary className="tool-activity-summary">
        <span className="tool-activity-count">{tools.length} steps</span>
        {preview ? <span className="tool-activity-preview">{preview}</span> : null}
      </summary>
      <div className="tool-activity-list">
        {tools.map((t) => (
          <ToolTraceLine key={t._i} it={t} />
        ))}
      </div>
    </details>
  );
}

function renderMd(text) {
  let html = esc(text);
  html = html.replace(/```([\s\S]*?)```/g, (_, code) => `<pre><code>${code}</code></pre>`);
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  html = html.replace(/\n/g, '<br/>');
  return html;
}

async function compressImage(file) {
  const dataUrl = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
  try {
    const img = new Image();
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = dataUrl;
    });
    const max = 1120;
    let w = img.width;
    let h = img.height;
    if (w > max || h > max) {
      const s = max / Math.max(w, h);
      w = Math.round(w * s);
      h = Math.round(h * s);
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.8);
  } catch {
    return dataUrl;
  }
}

export default function App() {
  const [status, setStatus] = useState('off');
  const [title, setTitle] = useState('Local AI');
  const [items, setItems] = useState([]);
  const [running, setRunning] = useState(false);
  const [runLogPath, setRunLogPath] = useState('');
  const [input, setInput] = useState('');
  const [mode, setMode] = useState('agent');
  const [effort, setEffort] = useState('medium');
  const [perfPreset, setPerfPreset] = useState('context');
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [modelsData, setModelsData] = useState(null);
  const [modelMain, setModelMain] = useState('');
  const [modelMmproj, setModelMmproj] = useState('');
  const [serverCtx, setServerCtx] = useState(24576);
  const [activeModelLabel, setActiveModelLabel] = useState('');
  const [modelBusy, setModelBusy] = useState(false);
  const [dlUrl, setDlUrl] = useState('');
  const [dlName, setDlName] = useState('');
  const [dlPct, setDlPct] = useState(null);
  const [catalogUrl, setCatalogUrl] = useState('');
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [showChats, setShowChats] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState('setup');
  const [modules, setModules] = useState(null);
  const [attached, setAttached] = useState([]);
  const [fileChanges, setFileChanges] = useState([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [maxCtx, setMaxCtx] = useState(24576);
  const [ctxUsed, setCtxUsed] = useState(0);
  const [ctxBreakdown, setCtxBreakdown] = useState({ system: 0, tools: 0, conversation: 0 });
  const [workspaceLabel, setWorkspaceLabel] = useState('');
  const [visionOk, setVisionOk] = useState(true);
  const [sttOk, setSttOk] = useState(true);
  const [sttEngine, setSttEngine] = useState('');
  const [preferSystemMic, setPreferSystemMic] = useState(false);
  const [micUi, setMicUi] = useState('idle');
  const [stream, setStream] = useState(null);
  const [pendingTools, setPendingTools] = useState([]);
  const [msgQueue, setMsgQueue] = useState([]);
  const [ac, setAc] = useState({ open: false, items: [], idx: 0, start: 0 });
  const [inlineEdit, setInlineEdit] = useState(null);
  const inputRef = useRef(null);
  const acModeRef = useRef(null);

  const micRef = useRef(null);
  const micChunksRef = useRef([]);
  const streamRef = useRef(null);

  const scrollRef = useRef(null);
  const stickBottomRef = useRef(true);
  const SCROLL_PIN_PX = 72;
  const showSettingsRef = useRef(false);
  const modeRef = useRef(mode);
  const effortRef = useRef(effort);
  const settingsRef = useRef(settings);
  const runningRef = useRef(running);

  modeRef.current = mode;
  effortRef.current = effort;
  settingsRef.current = settings;
  runningRef.current = running;
  showSettingsRef.current = showSettings;

  useEffect(() => {
    post('ready');
    post('getModules');
  }, []);

  useEffect(() => {
    const onMsg = (e) => {
      const m = e.data;
      switch (m.type) {
        case 'status':
          setStatus(m.state);
          if (m.state === 'ready') setTitle((prev) => (prev === 'Loading…' ? 'Local AI' : prev));
          else if (m.state === 'loading') setTitle('Loading…');
          else setTitle('Local AI (OFF)');
          break;
        case 'workspaceInfo':
          setWorkspaceLabel(m.label || '');
          break;
        case 'modelsData': {
          setModelsData(m);
          if (m.activeMain) setModelMain(m.activeMain);
          if (m.activeMmproj !== undefined) setModelMmproj(m.activeMmproj || '');
          if (m.server?.ctx) setServerCtx(Number(m.server.ctx) || 24576);
          if (m.activeLabel) {
            setActiveModelLabel(m.activeLabel);
            setTitle(String(m.activeLabel).replace(/\.gguf$/i, '').slice(0, 42));
          }
          if (m.catalogUrl !== undefined) setCatalogUrl(m.catalogUrl || '');
          if (m.serverModels?.[0]?.nCtx) setMaxCtx(Number(m.serverModels[0].nCtx) || maxCtx);
          break;
        }
        case 'modelSwitchStatus':
          setModelBusy(m.state === 'restarting');
          break;
        case 'modelDownload':
          if (m.phase === 'start') {
            setDlPct(0);
          } else if (m.phase === 'progress') {
            setDlPct(Number(m.pct) || 0);
          } else if (m.phase === 'done') {
            setDlPct(null);
            setDlUrl('');
            if (m.file) {
              if (isMmprojName(m.file)) setModelMmproj(m.file);
              else setModelMain(m.file);
            }
          } else if (m.phase === 'error' || m.phase === 'cancelled') {
            setDlPct(null);
          }
          break;
        case 'capabilities':
          if (m.caps?.context) setMaxCtx(Number(m.caps.context) || 24576);
          if (typeof m.caps?.vision === 'boolean') setVisionOk(m.caps.vision);
          break;
        case 'sttReady':
          setSttOk(m.engine !== 'disabled' && m.engine !== 'none');
          setSttEngine(m.engine || '');
          break;
        case 'captureHint':
          setPreferSystemMic(!!m.preferSystemMic);
          break;
        case 'settings': {
          if (!showSettingsRef.current) {
            const merged = { ...DEFAULT_SETTINGS, ...m.settings };
            setSettings((s) => ({ ...s, ...merged }));
            if (merged.effort) setEffort(merged.effort);
            const mp = matchPerfPreset(merged);
            if (mp) setPerfPreset(mp);
          }
          break;
        }
        case 'settingsSaved': {
          const merged = { ...DEFAULT_SETTINGS, ...(m.settings || {}) };
          setSettings((s) => ({ ...s, ...merged }));
          if (merged.effort) setEffort(merged.effort);
          const mp = matchPerfPreset(merged);
          if (mp) setPerfPreset(mp);
          break;
        }
        case 'modulesData':
          setModules(m.raw);
          break;
        case 'openSettings':
          setShowSettings(true);
          setSettingsTab(m.tab || 'setup');
          post('getModules');
          post('getModels');
          break;
        case 'chats':
          setChats(m.chats || []);
          setActiveChatId(m.activeId);
          break;
        case 'loadChat':
          setActiveChatId(m.activeId);
          setItems(m.items || []);
          setFileChanges(fileChangesFromItems(m.items || []));
          setStream(null);
          setPendingTools([]);
          setMsgQueue([]);
          setRunning(false);
          break;
        case 'undoState':
          setCanUndo(!!m.canUndo);
          setCanRedo(!!m.canRedo);
          break;
        case 'engageBegin':
          setRunning(true);
          break;
        case 'runLog':
          setRunLogPath(m.path || '');
          break;
        case 'agentStopped':
          setItems((its) => {
            const last = its[its.length - 1];
            if (last?.kind === 'notice' && last.text === 'Stopped.') return its;
            return [...its, { kind: 'notice', text: 'Stopped.' }];
          });
          break;
        case 'externalSend': {
          const item = {
            text: m.text,
            displayText: m.displayText || m.text,
            images: m.images || [],
          };
          if (runningRef.current) {
            setMsgQueue((q) => [
              ...q,
              { ...item, mode: modeRef.current, effort: effortRef.current, settings: settingsRef.current },
            ]);
          } else {
            dispatchOutgoing({
              ...item,
              mode: modeRef.current,
              effort: effortRef.current,
              settings: settingsRef.current,
            });
          }
          break;
        }
        case 'assistantStart':
          setRunning(true);
          setStream({ content: '', reasoning: '' });
          break;
        case 'assistantDelta':
          setStream((prev) => {
            if (!prev) return { content: m.content || '', reasoning: m.reasoning || '' };
            return {
              content: prev.content + (m.content || ''),
              reasoning: prev.reasoning + (m.reasoning || ''),
            };
          });
          break;
        case 'contextUsage':
          if (m.max) setMaxCtx(Number(m.max) || 24576);
          setCtxUsed(Number(m.used) || 0);
          setCtxBreakdown(m.breakdown || { system: 0, tools: 0, conversation: 0 });
          break;
        case 'assistantEnd':
          setStream((prev) => {
            if (prev?.content?.trim()) {
              setItems((its) => [
                ...its,
                { kind: 'ai', content: prev.content, reasoning: prev.reasoning, stats: m.stats },
              ]);
            }
            return null;
          });
          break;
        case 'toolStart':
          setPendingTools((p) => [
            ...p,
            {
              id: m.id,
              label: m.engageLine || m.name,
              needsApproval: m.needsApproval,
              name: m.name,
              args: m.args,
            },
          ]);
          setRunning(true);
          break;
        case 'toolEnd':
          setPendingTools((p) => p.filter((t) => t.id !== m.id));
          setItems((its) => {
            const item = {
              kind: 'tool',
              name: m.toolName || m.id,
              args: m.args,
              status: m.status,
              output: m.output,
              label: m.label,
            };
            const prev = its[its.length - 1];
            if (
              prev?.kind === 'tool' &&
              prev.status === item.status &&
              toolDisplayText(prev) === toolDisplayText(item)
            ) {
              return its;
            }
            return [...its, item];
          });
          break;
        case 'fileEdit':
          if (m.item) {
            setItems((its) => [...its, m.item]);
          }
          break;
        case 'fileChange':
          setFileChanges((fs) => {
            const ex = fs.find((f) => f.path === m.path);
            if (ex) {
              return fs.map((f) =>
                f.path === m.path
                  ? { ...f, added: f.added + (m.added || 0), removed: f.removed + (m.removed || 0) }
                  : f
              );
            }
            return [...fs, { path: m.path, added: m.added || 0, removed: m.removed || 0 }];
          });
          break;
        case 'fileChanges':
          setFileChanges(m.files || []);
          break;
        case 'error':
          setItems((its) => [...its, { kind: 'error', text: m.text }]);
          break;
        case 'agentDone':
          setRunning(false);
          setStream(null);
          setPendingTools([]);
          break;
        case 'voiceText':
          setMicUi('idle');
          setInput((v) => (v ? `${v} ${m.text}` : m.text));
          break;
        case 'micState':
          setMicUi(m.state === 'recording' ? 'recording' : m.state === 'transcribing' ? 'transcribing' : 'idle');
          if (m.state === 'idle') micRef.current = null;
          break;
        case 'pdfExtracted':
          setAttached((arr) =>
            arr.map((f) => (f.id === m.id ? { ...f, text: m.text, pending: false } : f))
          );
          break;
        case 'fileMatches':
          if (acModeRef.current === '@') {
            const q = (m.query || '').toLowerCase();
            const base = AT_BUILTINS.filter((c) => c.label.slice(1).includes(q));
            const files = (m.matches || []).map((f) => ({ label: `@${f}`, desc: 'file' }));
            setAc((prev) => ({
              ...prev,
              open: base.length + files.length > 0,
              items: [...base, ...files],
              idx: 0,
            }));
          }
          break;
        default:
          break;
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (canUndo && !runningRef.current) post('chatUndo');
      }
      if (e.key === 'Escape' && runningRef.current) {
        e.preventDefault();
        post('stop');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canUndo]);

  function dispatchOutgoing({ text, displayText, images, mode: md, effort: ef, settings: st }) {
    if (!text?.trim() && !images?.length) return;
    setItems((its) => [...its, { kind: 'user', text: displayText || text, images }]);
    setAttached([]);
    setInput('');
    stickBottomRef.current = true;
    setRunning(true);
    setFileChanges([]);
    post('send', {
      text,
      displayText: displayText || text,
      images,
      mode: md,
      settings: { ...st, effort: ef, think: ef !== 'fast' },
    });
  }

  const onFeedScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < SCROLL_PIN_PX;
    stickBottomRef.current = nearBottom;
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !stickBottomRef.current) return;
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
  }, [items, stream, pendingTools, running]);

  useEffect(() => {
    if (running || !msgQueue.length) return;
    const [next, ...rest] = msgQueue;
    setMsgQueue(rest);
    dispatchOutgoing(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- drain one at a time when idle
  }, [running, msgQueue]);

  const closeAc = () => {
    acModeRef.current = null;
    setAc({ open: false, items: [], idx: 0, start: 0 });
  };

  const pickAc = (index) => {
    const chosen = ac.items[index];
    if (!chosen) return;
    if (chosen.label === '/clear') {
      setInput('');
      closeAc();
      post('newChat');
      return;
    }
    if (chosen.label === '/compact') {
      setInput('');
      closeAc();
      post('compactChat');
      return;
    }
    const el = inputRef.current;
    const pos = el?.selectionStart ?? input.length;
    const before = input.slice(0, ac.start);
    const after = input.slice(pos);
    const next = `${before}${chosen.label} `;
    setInput(next + after);
    closeAc();
    requestAnimationFrame(() => {
      el?.focus();
      const p = next.length;
      el?.setSelectionRange(p, p);
    });
  };

  const onInputChange = (e) => {
    const val = e.target.value;
    const pos = e.target.selectionStart ?? val.length;
    setInput(val);
    const before = val.slice(0, pos);
    const slashM = before.match(/^\/([a-zA-Z0-9_-]*)$/);
    if (slashM) {
      const q = slashM[1].toLowerCase();
      const items = SLASH_CMDS.filter((c) => c.label.slice(1).startsWith(q));
      acModeRef.current = '/';
      setAc({ open: items.length > 0, items, idx: 0, start: 0 });
      return;
    }
    const atM = before.match(/(?:^|\s)@([a-zA-Z0-9_./-]*)$/);
    if (atM) {
      const start = before.lastIndexOf('@');
      const q = atM[1].toLowerCase();
      const items = AT_BUILTINS.filter((c) => c.label.slice(1).includes(q));
      acModeRef.current = '@';
      setAc({ open: items.length > 0, items, idx: 0, start });
      post('searchFiles', { query: atM[1] });
      return;
    }
    closeAc();
  };

  const onInputKeyDown = (e) => {
    if (ac.open && ac.items.length) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setAc((a) => ({ ...a, idx: (a.idx + 1) % a.items.length }));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setAc((a) => ({ ...a, idx: (a.idx - 1 + a.items.length) % a.items.length }));
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && acModeRef.current)) {
        e.preventDefault();
        pickAc(ac.idx);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAc();
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const removeQueued = (index) => {
    setMsgQueue((q) => q.filter((_, i) => i !== index));
  };

  const submit = () => {
    closeAc();
    const raw = input.trim();
    if (raw === '/clear') {
      setInput('');
      post('newChat');
      return;
    }
    if (raw === '/compact') {
      setInput('');
      post('compactChat');
      return;
    }
    if (attached.some((f) => f.pending)) return;
    let text = raw;
    if (/^\/explain\b/i.test(raw)) {
      text = raw.replace(/^\/explain\s*/i, '').trim() || 'Explain this code';
      if (!/@file\b/i.test(text)) text = `${text} @file`;
    } else if (/^\/fix\b/i.test(raw)) {
      text = raw.replace(/^\/fix\s*/i, '').trim() || 'Fix issues';
      if (!/@problems\b/i.test(text)) text = `${text} @problems`;
    }
    const images = attached.filter((a) => a.kind === 'image').map((a) => a.dataUrl);
    for (const a of attached.filter((x) => x.kind === 'text' && x.text)) {
      text = `${text}\n\n[${a.name}]\n\`\`\`\n${a.text}\n\`\`\``.trim();
    }
    if (!text && !images.length) return;
    const display = raw || (images.length ? 'Attached image(s)' : text);
    const payload = { text, displayText: display, images, mode, effort, settings };
    if (running) {
      setMsgQueue((q) => [...q, payload]);
      setInput('');
      setAttached([]);
      return;
    }
    dispatchOutgoing(payload);
  };

  const onPaste = async (e) => {
    const items = [...(e.clipboardData?.items || [])];
    for (const it of items) {
      if (!it.type.startsWith('image/')) continue;
      e.preventDefault();
      const file = it.getAsFile();
      if (!file || !visionOk) return;
      const dataUrl = await compressImage(file);
      setAttached((a) => [
        ...a,
        { id: `${Date.now()}_paste`, name: 'pasted image', kind: 'image', dataUrl },
      ]);
    }
  };

  const onFiles = async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    const next = [...attached];
    for (const file of files) {
      if (file.type.startsWith('image/')) {
        const dataUrl = await compressImage(file);
        next.push({ id: `${Date.now()}_${file.name}`, name: file.name, kind: 'image', dataUrl });
      } else if (file.type === 'application/pdf') {
        const b64 = await new Promise((res) => {
          const r = new FileReader();
          r.onload = () => res(String(r.result).split(',')[1]);
          r.readAsDataURL(file);
        });
        const id = `${Date.now()}_pdf`;
        next.push({ id, name: file.name, kind: 'text', pending: true, text: '' });
        setAttached([...next]);
        post('extractPdf', { id, name: file.name, base64: b64 });
      } else {
        const text = await file.text();
        next.push({ id: `${Date.now()}`, name: file.name, kind: 'text', text: text.slice(0, 80000) });
      }
    }
    setAttached(next);
  };

  const micStartedAt = useRef(0);

  const toggleMic = async () => {
    if (micUi === 'transcribing') return;
    if (preferSystemMic) {
      post('micToggle');
      return;
    }
    if (micUi === 'recording') {
      if (micRef.current?.state === 'recording') {
        micRef.current.stop();
        return;
      }
      post('micToggle');
      return;
    }
    try {
      const streamMedia = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = streamMedia;
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const rec = mime ? new MediaRecorder(streamMedia, { mimeType: mime }) : new MediaRecorder(streamMedia);
      micChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size) micChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        streamMedia.getTracks().forEach((t) => t.stop());
        const spokeMs = Date.now() - micStartedAt.current;
        const blob = new Blob(micChunksRef.current, { type: mime || 'audio/webm' });
        micRef.current = null;
        if (!blob.size || blob.size < 1200 || spokeMs < 700) {
          setMicUi('idle');
          setItems((its) => [
            ...its,
            { kind: 'error', text: 'Recording too short. Click Mic, speak 2–3 seconds, then Stop.' },
          ]);
          return;
        }
        setMicUi('transcribing');
        const reader = new FileReader();
        reader.onload = () => post('transcribeBlob', { dataUrl: reader.result });
        reader.readAsDataURL(blob);
      };
      micStartedAt.current = Date.now();
      rec.start(200);
      micRef.current = rec;
      setMicUi('recording');
    } catch (err) {
      setPreferSystemMic(true);
      post('micToggle');
      setItems((its) => [
        ...its,
        {
          kind: 'error',
          text: 'IDE blocked in-webview mic — using system recorder (pw-record). Click Mic to start, speak 2–3s, Mic again to stop.',
        },
      ]);
    }
  };

  const applyPerfPreset = (key) => {
    const p = PERF_PRESETS[key];
    if (!p) return;
    setPerfPreset(key);
    setEffort(p.effort);
    setSettings((s) => {
      const merged = {
        ...s,
        effort: p.effort,
        think: p.think,
        temperature: p.temperature,
        maxTokens: p.maxTokens,
      };
      post('saveSettings', { settings: merged });
      return merged;
    });
  };

  const openSettingsTab = (tab) => {
    setSettingsTab(tab);
    setShowSettings(true);
    post('getModules');
    post('getModels');
  };

  const activateModel = (mainFile, mmprojFile) => {
    if (!mainFile || modelBusy || running) return;
    const mm = mmprojFile || guessMmprojForMain(mainFile, modelsData?.installed?.mmproj);
    post('switchModel', { mainFile, mmprojFile: mm || undefined, restart: true });
  };

  const saveSettings = () => {
    const merged = {
      ...settings,
      effort,
      think: effort !== 'fast',
    };
    setSettings(merged);
    post('saveSettings', { settings: merged });
    post('saveModules', { raw: modules });
    setShowSettings(false);
  };

  const toggleModule = (id) => {
    if (!modules?.modules?.[id]) return;
    setModules({
      ...modules,
      modules: {
        ...modules.modules,
        [id]: { ...modules.modules[id], enabled: !modules.modules[id].enabled },
      },
    });
  };

  const statusLabel =
    status === 'ready' ? 'On' : status === 'loading' ? 'Starting' : 'Off';
  const folderLabel = workspaceLabel || 'No folder';
  const folderShort =
    folderLabel.length > 28 ? `${folderLabel.replace(/^.*[/\\]/, '').slice(0, 24)}…` : folderLabel;
  const chatTitle =
    chats.find((c) => c.id === activeChatId)?.title?.trim() || 'New chat';
  const lastUserIdx = (() => {
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].kind === 'user') return i;
    }
    return -1;
  })();

  const feedBlocks = useMemo(() => chunkFeedItems(items), [items]);

  const cancelInlineEdit = () => setInlineEdit(null);

  const commitInlineEdit = () => {
    if (!inlineEdit) return;
  const draft = inlineEdit.draft.trim();
    if (!draft || draft === inlineEdit.original.trim()) {
      cancelInlineEdit();
      return;
    }
    setRunning(true);
    post('applyMessageEdit', {
      index: inlineEdit.index,
      text: draft,
      mode,
      effort,
      settings: { ...settings, effort, think: effort !== 'fast' },
    });
    cancelInlineEdit();
  };

  return (
    <div className="ide-chat">
      <header className="ide-topbar">
        <div className="ide-topbar-left">
          <button
            type="button"
            className="crumb-icon-btn"
            onClick={() => setShowChats(true)}
            title="Chat history"
            aria-label="Chat history"
          >
            <IconChatHistory />
          </button>
          <nav className="ide-breadcrumb" aria-label="Location" title={folderLabel}>
            <span className="crumb-part crumb-folder">{folderShort}</span>
            <span className="crumb-sep" aria-hidden>
              ›
            </span>
            <button type="button" className="crumb-part crumb-chat" onClick={() => setShowChats(true)}>
              {chatTitle}
            </button>
          </nav>
        </div>
        <div className="ide-toolbar">
          <button
            type="button"
            className="model-chip-btn"
            title={activeModelLabel || 'Open model library'}
            onClick={() => openSettingsTab('models')}
          >
            {shortModelName(activeModelLabel)}
          </button>
          <button
            type="button"
            className="crumb-icon-btn"
            onClick={() => post('newChat')}
            title="New chat"
            aria-label="New chat"
          >
            <IconPlus />
          </button>
          <button
            type="button"
            className="crumb-icon-btn"
            title="Settings"
            aria-label="Settings"
            onClick={() => openSettingsTab('setup')}
          >
            <IconSettings />
          </button>
        </div>
      </header>

      <div
        className="ide-feed flex w-full flex-col gap-3"
        ref={scrollRef}
        onScroll={onFeedScroll}
      >
        {!items.length && !stream && (
          <p className="chat-hint">
            <span className="chat-hint-cmd">@file</span>
            <span className="chat-hint-cmd">@git</span>
            <span className="chat-hint-sep">·</span>
            <span className="chat-hint-cmd">/explain</span>
            <span className="chat-hint-cmd">/fix</span>
          </p>
        )}
        {feedBlocks.map((block, bi) => {
          const i = block._i;
          if (block.kind === 'tool_group') {
            if (block.tools.length === 1) {
              return (
                <div key={block.tools[0]._i} className="feed-block">
                  <ToolTraceLine it={block.tools[0]} />
                </div>
              );
            }
            const isLast = bi === feedBlocks.length - 1;
            return (
              <div key={`tg-${block.tools[0]._i}`} className="feed-block">
                <ToolActivityGroup
                  tools={block.tools}
                  defaultOpen={Boolean(running && isLast)}
                />
              </div>
            );
          }
          if (block.kind === 'file_edit_group') {
            return (
              <div key={`feg-${block._i}`} className="feed-block">
                <FileEditGroup
                  edits={block.edits}
                  onReview={(path) => post('openChangedFile', { path })}
                />
              </div>
            );
          }
          const it = block;
          if (it.kind === 'user') {
            return (
              <div key={i} className="feed-block">
              <UserMessage
                text={it.text}
                images={it.images}
                index={i}
                running={running}
                canUndo={canUndo && i === lastUserIdx}
                editing={inlineEdit?.index === i}
                editDraft={inlineEdit?.index === i ? inlineEdit.draft : ''}
                onStartEdit={() => {
                  if (running || inlineEdit) return;
                  setInlineEdit({ index: i, draft: it.text || '', original: it.text || '' });
                }}
                onEditDraft={(v) =>
                  setInlineEdit((cur) => (cur?.index === i ? { ...cur, draft: v } : cur))
                }
                onCancelEdit={cancelInlineEdit}
                onCommitEdit={commitInlineEdit}
                onUndo={() => post('chatUndo')}
              />
              </div>
            );
          }
          if (it.kind === 'ai') {
            return (
              <div key={i} className="feed-block">
                <div className="assistant-block prose-chat">
                  {it.reasoning ? (
                    <details className="mb-2 text-[11px] text-[var(--vscode-descriptionForeground)]">
                      <summary className="cursor-pointer">Thought</summary>
                      <pre className="mt-1 whitespace-pre-wrap">{it.reasoning}</pre>
                    </details>
                  ) : null}
                  <div dangerouslySetInnerHTML={{ __html: renderMd(it.content || '') }} />
                </div>
              </div>
            );
          }
          if (it.kind === 'error') {
            return (
              <div key={i} className="feed-block text-[11px] text-[var(--vscode-errorForeground)]">
                {it.text}
              </div>
            );
          }
          if (it.kind === 'notice') {
            return (
              <div key={i} className="feed-block chat-notice">
                {it.text}
              </div>
            );
          }
          if (it.kind === 'file_edit') {
            return (
              <div key={i} className="feed-block">
                <FileEditCard
                  it={it}
                  onReview={(path) => post('openChangedFile', { path })}
                />
              </div>
            );
          }
          return null;
        })}
        {stream ? (
          <div className="feed-block assistant-block prose-chat">
            {stream.reasoning ? (
              <details open className="mb-2 text-[11px] text-[var(--vscode-descriptionForeground)]">
                <summary className="cursor-pointer">Thinking…</summary>
                <pre className="mt-1 whitespace-pre-wrap">{stream.reasoning}</pre>
              </details>
            ) : null}
            <div dangerouslySetInnerHTML={{ __html: renderMd(stream.content) }} />
          </div>
        ) : null}
        {pendingTools.map((t) => (
          <div key={t.id} className="tool-pending">
            <b>{t.label}</b>
            {t.needsApproval ? (
              <div className="mt-1 flex flex-wrap gap-1">
                <button type="button" className="btn btn-primary" onClick={() => post('approve', { decision: 'approve' })}>
                  Approve
                </button>
                <button type="button" className="btn" onClick={() => post('approve', { decision: 'always' })}>
                  Grant all
                </button>
                <button type="button" className="btn" onClick={() => post('approve', { decision: 'reject' })}>
                  Reject
                </button>
              </div>
            ) : null}
          </div>
        ))}
      </div>

      <footer className="ide-composer-wrap">
        {fileChanges.length > 0 ? (
          <FileStrip
            fileChanges={fileChanges}
            canUndo={canUndo}
            onReview={(path) => post('openChangedFile', { path })}
            onUndoAll={() => post('chatUndoAll')}
          />
        ) : null}
        {(attached.length > 0 || micUi !== 'idle') && (
          <div className="attach-strip">
            {attached.map((a) =>
              a.kind === 'image' && a.dataUrl ? (
                <div key={a.id} className="attach-thumb" title={a.name}>
                  <img src={a.dataUrl} alt={a.name} className="attach-thumb-img" />
                  <button
                    type="button"
                    className="attach-thumb-remove"
                    aria-label={`Remove ${a.name}`}
                    onClick={() => setAttached((x) => x.filter((y) => y.id !== a.id))}
                  >
                    ×
                  </button>
                </div>
              ) : (
                <span key={a.id} className="attach-file">
                  {a.name}
                  {a.pending ? '…' : ''}
                  <button
                    type="button"
                    className="attach-file-x"
                    onClick={() => setAttached((x) => x.filter((y) => y.id !== a.id))}
                  >
                    ×
                  </button>
                </span>
              )
            )}
            {micUi === 'recording' ? (
              <span className="text-red-400">Listening… click mic again to stop</span>
            ) : null}
            {micUi === 'transcribing' ? <span>Speech → text…</span> : null}
          </div>
        )}
        <div className={`ide-composer${running ? ' ide-composer-busy' : ''}`}>
          {msgQueue.length > 0 ? (
            <div className="queue-strip" aria-label="Queued follow-ups">
              {msgQueue.map((m, i) => {
                const label = String(m.displayText || m.text || 'Follow-up').trim();
                const preview = label.length > 72 ? `${label.slice(0, 72)}…` : label;
                return (
                  <div key={`q-${i}-${preview.slice(0, 12)}`} className="queue-pill">
                    <span className="queue-pill-text" title={label}>
                      {preview}
                    </span>
                    <button
                      type="button"
                      className="queue-pill-remove"
                      aria-label="Remove from queue"
                      onClick={() => removeQueued(i)}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}
          {ac.open && ac.items.length && !running ? (
            <div className="ac-pop" role="listbox">
              {ac.items.map((it, i) => (
                <button
                  key={`${it.label}-${i}`}
                  type="button"
                  className={`ac-item${i === ac.idx ? ' active' : ''}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pickAc(i);
                  }}
                >
                  <span className="ac-label">{it.label}</span>
                  <span className="ac-desc">{it.desc}</span>
                </button>
              ))}
            </div>
          ) : null}
          <textarea
            ref={inputRef}
            className="ide-composer-input"
            rows={1}
            value={input}
            onPaste={onPaste}
            onChange={onInputChange}
            onKeyDown={onInputKeyDown}
            placeholder={running ? 'Add follow-up…' : 'Message… @file /explain'}
            disabled={micUi === 'transcribing'}
          />
          <div className="ide-composer-bar">
            {!running ? (
              <>
                <select
                  className="ide-select"
                  value={mode}
                  aria-label="Mode"
                  onChange={(e) => setMode(e.target.value)}
                >
                  <option value="agent">Agent</option>
                  <option value="ask">Ask</option>
                </select>
                {visionOk ? (
                  <label className="crumb-icon-btn cursor-pointer" title="Attach files" aria-label="Attach files">
                    <IconAttach />
                    <input
                      type="file"
                      multiple
                      hidden
                      accept="image/*,.pdf,.md,.txt,.json,.ts,.tsx,.js,.jsx,.py"
                      onChange={onFiles}
                    />
                  </label>
                ) : null}
                <button
                  type="button"
                  className={`crumb-icon-btn${micUi === 'recording' ? ' crumb-icon-recording' : ''}`}
                  disabled={micUi === 'transcribing'}
                  title={
                    micUi === 'recording'
                      ? 'Stop recording'
                      : micUi === 'transcribing'
                        ? 'Transcribing…'
                        : 'Voice input'
                  }
                  aria-label={micUi === 'recording' ? 'Stop recording' : 'Voice input'}
                  onClick={toggleMic}
                >
                  {micUi === 'recording' ? <IconRecStop /> : <IconMic />}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="composer-running composer-running-busy"
                title={runLogPath ? `View run log: ${runLogPath} (Esc to stop)` : 'Agent is working (Esc to stop)'}
                onClick={() => post('openRunLog')}
              >
                Running
              </button>
            )}
            <div className="ide-composer-actions">
              <ContextMeter
                used={ctxUsed}
                max={maxCtx}
                breakdown={ctxBreakdown}
                onCompact={() => post('compactChat')}
              />
              {running ? (
                <button
                  type="button"
                  className="btn-send btn-send-stop"
                  title="Stop (Esc)"
                  aria-label="Stop"
                  onClick={() => post('stop')}
                >
                  <IconRecStop />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-send"
                  title="Send"
                  aria-label="Send"
                  onClick={submit}
                  disabled={micUi === 'transcribing'}
                >
                  <IconSendUp />
                </button>
              )}
            </div>
          </div>
        </div>
      </footer>

      {showChats ? (
        <div className="fixed inset-0 z-30 flex bg-black/45" onClick={() => setShowChats(false)}>
          <div
            className="flex h-full w-[min(300px,86%)] flex-col gap-2 border-r border-[var(--vscode-panel-border)] bg-[var(--vscode-sideBar-background)] p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="m-0 text-[11px] font-medium">Past chats</h3>
            <button type="button" className="btn" onClick={() => { post('newChat'); setShowChats(false); }}>
              New chat
            </button>
            <ChatList
              chats={chats}
              activeChatId={activeChatId}
              onSelect={(id) => {
                post('selectChat', { id });
                setShowChats(false);
              }}
              onDelete={(id) => post('deleteChat', { id })}
              onRename={(id, title) => post('renameChat', { id, title })}
            />
          </div>
        </div>
      ) : null}

      {showSettings ? (
        <div className="settings-full" role="dialog" aria-label="Settings">
          <header className="settings-full-head">
            <button type="button" className="tb" onClick={() => setShowSettings(false)}>
              ← Back
            </button>
            <span className="settings-full-title">Settings</span>
            <button type="button" className="btn btn-primary" onClick={saveSettings}>
              Save
            </button>
          </header>
          <nav className="settings-tabs" aria-label="Settings sections">
            {[
              ['setup', 'Setup'],
              ['models', 'Models'],
              ['chat', 'Chat & access'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`settings-tab${settingsTab === id ? ' active' : ''}`}
                onClick={() => setSettingsTab(id)}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="settings-full-body">
            {settingsTab === 'setup' ? (
              <>
                <section className="settings-section">
                  <div className="settings-section-title">Easy configure</div>
                  <p className="settings-hint">
                    One pass for folders, server tuning for this PC, then pick a model on the{' '}
                    <button type="button" className="msg-link" onClick={() => setSettingsTab('models')}>
                      Models
                    </button>{' '}
                    tab.
                  </p>
                  <div className="mb-2 flex flex-wrap gap-1">
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={modelBusy}
                      onClick={() => post('quickSetup')}
                    >
                      Initialize &amp; tune for this PC
                    </button>
                    <button type="button" className="btn" onClick={() => post('toggle')}>
                      {status === 'ready' ? 'Server off' : 'Server on'}
                    </button>
                    <button type="button" className="btn" onClick={() => post('getModels')}>
                      Rescan models
                    </button>
                  </div>
                  <p className="settings-hint">
                    Server: <strong>{statusLabel}</strong>
                    {activeModelLabel ? (
                      <>
                        {' '}
                        · Model: <strong>{shortModelName(activeModelLabel)}</strong>
                      </>
                    ) : null}
                    {modelBusy ? ' · Restarting…' : ''}
                  </p>
                  {modelsData?.system ? (
                    <div className="sys-card">
                      <div className="sys-card-title">This machine</div>
                      <div className="sys-card-grid">
                        <span>RAM</span>
                        <strong>{modelsData.system.ramGb} GB</strong>
                        <span>CPUs</span>
                        <strong>{modelsData.system.cpus}</strong>
                        <span>Context (now)</span>
                        <strong>{(modelsData.server?.ctx || serverCtx).toLocaleString()} tokens</strong>
                        <span>Suggested ctx</span>
                        <strong>{(modelsData.recommend?.ctx || 24576).toLocaleString()} tokens</strong>
                        <span>Threads</span>
                        <strong>
                          {modelsData.server?.threads ?? '—'} → suggest{' '}
                          {modelsData.recommend?.threads ?? '—'}
                        </strong>
                        <span>GPU device</span>
                        <strong>{modelsData.server?.device || 'Vulkan1'}</strong>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary mt-2"
                        disabled={modelBusy}
                        onClick={() => post('applySystemTuning', { restart: true })}
                      >
                        Apply suggested server settings
                      </button>
                    </div>
                  ) : null}
                  {modelsData?.llmRoot ? (
                    <p className="settings-hint mt-2 text-[10px]">
                      LLM root: <code>{modelsData.llmRoot}</code>
                      {' · '}
                      <button type="button" className="msg-link" onClick={() => post('openModelsFolder')}>
                        Open models folder
                      </button>
                      {' · '}
                      <button type="button" className="msg-link" onClick={() => post('ensureSetup')}>
                        Repair layout
                      </button>
                    </p>
                  ) : null}
                </section>
              </>
            ) : null}

            {settingsTab === 'models' ? (
              <>
                <section className="settings-section">
                  <div className="settings-section-title">Loaded on server (live)</div>
                  <p className="settings-hint mb-2">
                    From <code className="text-[10px]">{modelsData?.apiUrl || '…'}/v1/models</code>
                    {modelsData?.catalogFetchedAt ? (
                      <>
                        {' '}
                        · refreshed {new Date(modelsData.catalogFetchedAt).toLocaleTimeString()}
                      </>
                    ) : null}
                    {' · '}
                    <button type="button" className="msg-link" onClick={() => post('getModels')}>
                      Refresh
                    </button>
                  </p>
                  {!modelsData?.serverOnline ? (
                    <p className="settings-hint">Server off or not reachable — turn server on in Setup.</p>
                  ) : (
                    <div className="model-grid">
                      {(modelsData?.serverModels || []).map((live) => (
                        <div key={live.id} className="model-card active">
                          <div className="model-card-head">
                            <span className="model-card-title">{shortModelName(live.file)}</span>
                            <span className="model-card-badge">Live</span>
                          </div>
                          <div className="model-card-meta">
                            {live.nCtx ? `${live.nCtx.toLocaleString()} ctx` : ''}
                            {live.nCtxTrain ? ` · train ${Math.round(live.nCtxTrain / 1000)}k` : ''}
                            {live.ftype ? ` · ${live.ftype}` : ''}
                          </div>
                          <div className="model-card-meta">
                            {formatParamCount(live.nParams)}
                            {live.sizeBytes ? ` · ${formatBytesShort(live.sizeBytes)}` : ''}
                            {live.multimodal ? ' · vision' : ''}
                          </div>
                          <div className="model-card-file" title={live.id}>
                            {live.file}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="settings-section">
                  <div className="settings-section-title">On disk ({modelsData?.modelCount ?? 0})</div>
                  <p className="settings-hint">Scanned from your models folder — click to switch and restart server.</p>
                  {!modelsData?.installed?.main?.length ? (
                    <p className="settings-hint">No .gguf files yet — use open presets below or drop files into the models folder.</p>
                  ) : (
                    <div className="model-grid">
                      {(modelsData?.installed?.main || []).map((row) => {
                        const active = row.file === modelsData?.activeMain;
                        const live = serverMetaForFile(row.file, modelsData?.serverModels);
                        return (
                          <div key={row.file} className={`model-card${active ? ' active' : ''}`}>
                            <div className="model-card-head">
                              <span className="model-card-title">{shortModelName(row.file)}</span>
                              {live ? <span className="model-card-badge">Live</span> : null}
                              {active && !live ? <span className="model-card-badge">Active</span> : null}
                            </div>
                            <div className="model-card-meta">
                              {row.size}
                              {live?.nCtx ? ` · ${live.nCtx.toLocaleString()} ctx` : ''}
                            </div>
                            <div className="model-card-file" title={row.file}>
                              {row.file}
                            </div>
                            <button
                              type="button"
                              className="btn btn-primary model-card-btn"
                              disabled={modelBusy || running || active}
                              onClick={() => activateModel(row.file)}
                            >
                              {active ? 'In use' : 'Use model'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="settings-section">
                  <div className="settings-section-title">Catalog (dynamic)</div>
                  <p className="settings-hint mb-2">
                    Fetched from{' '}
                    <code className="max-w-full truncate text-[10px]">
                      {modelsData?.catalogSource || '~/llm/model-catalog.json'}
                    </code>
                    {modelsData?.catalogError ? (
                      <span className="text-[var(--vscode-errorForeground)]"> · {modelsData.catalogError}</span>
                    ) : null}
                  </p>
                  <label className="mb-2 flex flex-col gap-1 text-[11px] text-[var(--vscode-descriptionForeground)]">
                    Remote catalog URL (optional, JSON)
                    <div className="flex flex-wrap gap-1">
                      <input
                        className="field min-w-0 flex-1"
                        placeholder="https://…/model-catalog.json"
                        value={catalogUrl}
                        onChange={(e) => setCatalogUrl(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn"
                        onClick={() => post('saveCatalogUrl', { url: catalogUrl.trim() })}
                      >
                        Save &amp; fetch
                      </button>
                    </div>
                  </label>
                  {!modelsData?.catalog?.filter((c) => c.id !== 'custom-url').length ? (
                    <p className="settings-hint">Empty catalog — edit model-catalog.json in your LLM root or set a URL above.</p>
                  ) : (
                  <div className="model-grid">
                    {(modelsData?.catalog || [])
                      .filter((c) => c.id !== 'custom-url')
                      .map((c) => {
                        const active = c.mainFile && c.mainFile === modelsData?.activeMain;
                        return (
                          <div key={c.id} className={`model-card${active ? ' active' : ''}`}>
                            <div className="model-card-head">
                              <span className="model-card-title">{c.label}</span>
                              {active ? <span className="model-card-badge">Active</span> : null}
                            </div>
                            {c.sizeHint ? <div className="model-card-meta">{c.sizeHint}</div> : null}
                            {c.tags?.length ? (
                              <div className="model-card-tags">
                                {c.tags.map((t) => (
                                  <span key={t} className="model-tag">
                                    {t}
                                  </span>
                                ))}
                              </div>
                            ) : null}
                            {c.notes ? <p className="model-card-notes">{c.notes}</p> : null}
                            <button
                              type="button"
                              className="btn btn-primary model-card-btn"
                              disabled={modelBusy || dlPct != null || running}
                              onClick={() => {
                                if (c.installed && c.mainFile) {
                                  activateModel(c.mainFile, c.mmprojFile);
                                } else {
                                  post('useCatalog', { catalogId: c.id });
                                }
                              }}
                            >
                              {c.installed ? (active ? 'In use' : 'Use') : c.canDownload ? 'Download & use' : 'Add file manually'}
                            </button>
                          </div>
                        );
                      })}
                  </div>
                  )}
                </section>

                <section className="settings-section">
                  <div className="settings-section-title">Advanced</div>
                  <label className="mb-2 flex flex-col gap-1 text-[11px] text-[var(--vscode-descriptionForeground)]">
                    Main model (.gguf)
                    <select
                      className="field"
                      value={modelMain}
                      disabled={modelBusy}
                      onChange={(e) => {
                        const v = e.target.value;
                        setModelMain(v);
                        const mm = guessMmprojForMain(v, modelsData?.installed?.mmproj);
                        if (mm) setModelMmproj(mm);
                      }}
                    >
                      {!modelsData?.installed?.main?.length ? (
                        <option value="">No models — download below</option>
                      ) : null}
                      {(modelsData?.installed?.main || []).map((row) => (
                        <option key={row.file} value={row.file}>
                          {row.file} ({row.size})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="mb-2 flex flex-col gap-1 text-[11px] text-[var(--vscode-descriptionForeground)]">
                    Vision mmproj (optional)
                    <select
                      className="field"
                      value={modelMmproj}
                      disabled={modelBusy}
                      onChange={(e) => setModelMmproj(e.target.value)}
                    >
                      <option value="">None (text-only)</option>
                      {(modelsData?.installed?.mmproj || []).map((row) => (
                        <option key={row.file} value={row.file}>
                          {row.file} ({row.size})
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary mb-3"
                    disabled={modelBusy || !modelMain || running}
                    onClick={() => activateModel(modelMain, modelMmproj)}
                  >
                    Use selection &amp; restart
                  </button>
                  <label className="mb-2 flex flex-col gap-1 text-[11px] text-[var(--vscode-descriptionForeground)]">
                    <span>Context window size in tokens (llama-server -c)</span>
                    <input
                      className="field"
                      type="number"
                      min={4096}
                      max={131072}
                      step={1024}
                      value={serverCtx}
                      disabled={modelBusy}
                      onChange={(e) => setServerCtx(parseInt(e.target.value, 10) || 24576)}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn mb-3"
                    disabled={modelBusy}
                    onClick={() =>
                      post('saveModelServer', { server: { ctx: serverCtx }, restart: true })
                    }
                  >
                    Save context &amp; restart
                  </button>
                  <div className="settings-section-title mb-1 text-[11px]">Custom download URL</div>
                  <input
                    className="field mb-2"
                    placeholder="https://huggingface.co/.../resolve/main/model.gguf"
                    value={dlUrl}
                    disabled={dlPct != null}
                    onChange={(e) => setDlUrl(e.target.value)}
                  />
                  <input
                    className="field mb-2"
                    placeholder="File name, e.g. MyModel-Q4_K_M.gguf"
                    value={dlName}
                    disabled={dlPct != null}
                    onChange={(e) => setDlName(e.target.value)}
                  />
                  {dlPct != null ? (
                    <p className="mb-2 text-[11px] text-[var(--vscode-descriptionForeground)]">
                      Downloading… {Math.round(dlPct)}%
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!dlUrl.trim() || !dlName.trim() || dlPct != null || modelBusy}
                      onClick={() =>
                        post('downloadModel', { url: dlUrl.trim(), fileName: dlName.trim() })
                      }
                    >
                      Download only
                    </button>
                    {dlPct != null ? (
                      <button type="button" className="btn" onClick={() => post('cancelModelDownload')}>
                        Cancel
                      </button>
                    ) : null}
                  </div>
                </section>
              </>
            ) : null}

            {settingsTab === 'chat' ? (
              <>
            <section className="settings-section">
              <div className="settings-section-title">Model performance</div>
              <p className="settings-hint">
                Pick a preset for this machine (Qwen 9B · 24k context). Saved to disk; applies to new sends.
              </p>
              {Object.entries(PERF_PRESETS).map(([key, p]) => (
                <button
                  key={key}
                  type="button"
                  className={`perf-preset ${perfPreset === key ? 'active' : ''}`}
                  onClick={() => applyPerfPreset(key)}
                >
                  <div className="perf-preset-title">{p.title}</div>
                  <div className="perf-preset-desc">{p.desc}</div>
                </button>
              ))}
              <details className="mt-2 text-[11px]">
                <summary className="cursor-pointer text-[var(--vscode-descriptionForeground)]">
                  Fine-tune (temperature & max tokens)
                </summary>
                <div className="mt-2 flex flex-col gap-2">
                  <label className="flex flex-col gap-1 text-[var(--vscode-descriptionForeground)]">
                    Temperature {settings.temperature.toFixed(2)}
                    <input
                      className="w-full"
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={settings.temperature}
                      onChange={(e) =>
                        setSettings({ ...settings, temperature: parseFloat(e.target.value) })
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[var(--vscode-descriptionForeground)]">
                    Max output tokens (per reply)
                    <input
                      className="field"
                      type="number"
                      min={256}
                      max={16384}
                      step={256}
                      value={settings.maxTokens}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          maxTokens: parseInt(e.target.value, 10) || 4096,
                        })
                      }
                    />
                    <span className="text-[10px] leading-snug opacity-90">
                      Long chats auto-trim oldest turns to fit the model context (~{Math.round(maxCtx / 1000)}K).
                      This setting only caps how much the model may write back—not the input limit.
                    </span>
                  </label>
                  <label className="flex flex-col gap-1 text-[var(--vscode-descriptionForeground)]">
                    Extra system prompt
                    <textarea
                      className="field"
                      rows={2}
                      placeholder="Optional — added to every turn"
                      value={settings.systemPrompt || ''}
                      onChange={(e) => setSettings({ ...settings, systemPrompt: e.target.value })}
                    />
                  </label>
                </div>
              </details>
            </section>

            <section className="settings-section">
              <div className="settings-section-title">Full access</div>
              <p className="settings-hint">
                When all are on, saved modules in local-ai-permissions.json stay enabled and edits/shell run without
                approve popups.
              </p>
              <SettingRow
                label="Read & search files"
                checked={settings.allowRead}
                onChange={(v) => setSettings({ ...settings, allowRead: v })}
              />
              <SettingRow
                label="Edit & write files"
                checked={settings.allowWrite}
                onChange={(v) => setSettings({ ...settings, allowWrite: v })}
              />
              <SettingRow
                label="Run shell commands"
                checked={settings.allowRun}
                onChange={(v) => setSettings({ ...settings, allowRun: v })}
              />
              <SettingRow
                label="Full access — run tools without asking"
                checked={settings.permissionsGranted}
                onChange={(v) =>
                  setSettings({
                    ...settings,
                    permissionsGranted: v,
                    allowRead: v ? true : settings.allowRead,
                    allowWrite: v ? true : settings.allowWrite,
                    allowRun: v ? true : settings.allowRun,
                  })
                }
              />
            </section>

            {modules?.modules ? (
              <section className="settings-section">
                <div className="settings-section-title">Saved permissions</div>
                <p className="settings-hint">Stored in local-ai-permissions.json on this PC.</p>
                {Object.entries(modules.modules).map(([id, mod]) => (
                  <SettingRow
                    key={id}
                    label={mod.detail ? `${mod.label || id} — ${mod.detail}` : mod.label || id}
                    checked={!!mod.enabled}
                    onChange={() => toggleModule(id)}
                  />
                ))}
              </section>
            ) : null}
              </>
            ) : null}
          </div>
          <footer className="settings-full-foot">
            <button type="button" className="btn" onClick={() => setShowSettings(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={saveSettings}>
              Save changes
            </button>
          </footer>
        </div>
      ) : null}
    </div>
  );
}

function formatTok(n) {
  const v = Number(n) || 0;
  if (v >= 1000) return `~${(v / 1000).toFixed(1)}K`;
  return v.toLocaleString();
}

function ContextMeter({ used, max, breakdown, onCompact }) {
  const anchorRef = useRef(null);
  const popRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [popStyle, setPopStyle] = useState(null);
  const pct = max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 0;
  const color = pct >= 85 ? '#ef4444' : pct >= 60 ? '#f59e0b' : '#10b981';
  const circ = 2 * Math.PI * 7;
  const offset = circ * (1 - pct / 100);
  const leftTok = Math.max(0, max - used);
  const segs = [
    { key: 'system', label: 'System prompt', color: '#6b7280', v: breakdown?.system || 0 },
    { key: 'tools', label: 'Tool definitions', color: '#a855f7', v: breakdown?.tools || 0 },
    { key: 'conversation', label: 'Conversation', color: '#f97316', v: breakdown?.conversation || 0 },
  ];
  const barTotal = segs.reduce((a, s) => a + s.v, 0) || 1;

  const positionPop = useCallback(() => {
    const anchor = anchorRef.current;
    const pop = popRef.current;
    if (!anchor || !pop) return;
    const gap = 8;
    const pad = 8;
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(272, vw - pad * 2);
    let left = rect.right - width;
    left = Math.max(pad, Math.min(left, vw - width - pad));
    const popH = pop.offsetHeight || 240;
    let top = rect.top - popH - gap;
    if (top < pad) {
      top = rect.bottom + gap;
      if (top + popH > vh - pad) {
        top = Math.max(pad, vh - popH - pad);
      }
    }
    setPopStyle({ top, left, width });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setPopStyle(null);
      return undefined;
    }
    const id = requestAnimationFrame(() => positionPop());
    const onReflow = () => positionPop();
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
    };
  }, [open, used, max, pct, positionPop]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      const t = e.target;
      if (anchorRef.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const popPanel = (
    <div
      ref={popRef}
      className={`ctx-pop ctx-pop-portal${popStyle ? '' : ' ctx-pop-measure'}`}
      style={
        popStyle
          ? { top: popStyle.top, left: popStyle.left, width: popStyle.width }
          : { top: -10000, left: 0, width: 272 }
      }
      role="dialog"
      aria-label="Context usage"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="ctx-pop-row">
        <span className="ctx-pop-title">Context usage</span>
        <span>{pct}% full</span>
      </div>
      <div className="ctx-pop-row ctx-pop-sub">
        <span>{formatTok(used)} used</span>
        <span>
          {formatTok(max)} max · {formatTok(leftTok)} left
        </span>
      </div>
      <div className="ctx-stack-bar" aria-hidden>
        {segs.map((s) => (
          <span
            key={s.key}
            className="ctx-stack-seg"
            style={{ flexGrow: Math.max(s.v, barTotal > 0 ? 0 : 1), background: s.color, opacity: s.v ? 1 : 0.25 }}
          />
        ))}
      </div>
      {segs.map((s) => (
        <div key={`${s.key}-leg`} className="ctx-legend-row">
          <span className="ctx-swatch" style={{ background: s.color }} />
          <span className="ctx-legend-label">{s.label}</span>
          <span className="ctx-legend-n">{s.v.toLocaleString()}</span>
        </div>
      ))}
      <button
        type="button"
        className="ctx-compact-link"
        onClick={() => {
          onCompact();
          setOpen(false);
        }}
      >
        Compact chat (/compact)
      </button>
    </div>
  );

  return (
    <>
      {open
        ? createPortal(
            <>
              <div className="ctx-pop-backdrop" aria-hidden onMouseDown={() => setOpen(false)} />
              {popPanel}
            </>,
            document.body
          )
        : null}
      <span
        ref={anchorRef}
        className={`ctx-meter${open ? ' ctx-open' : ''}`}
        role="button"
        tabIndex={0}
        aria-label={`Context usage ${pct} percent. Click for details.`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((v) => !v);
          }
        }}
      >
        <span className="ctx-pct">{pct}%</span>
        <svg className="ctx-ring" viewBox="0 0 18 18" aria-hidden>
          <circle className="ctx-ring-bg" cx="9" cy="9" r="7" />
          <circle
            className="ctx-ring-fg"
            cx="9"
            cy="9"
            r="7"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            style={{ stroke: color }}
          />
        </svg>
      </span>
    </>
  );
}

function UserMessage({
  text,
  images,
  running,
  canUndo,
  editing,
  editDraft,
  onStartEdit,
  onEditDraft,
  onCancelEdit,
  onCommitEdit,
  onUndo,
}) {
  const editRef = useRef(null);
  useEffect(() => {
    if (editing) editRef.current?.focus();
  }, [editing]);

  return (
    <div className={`user-bubble-wrap${editing ? ' is-editing' : ''}${canUndo ? ' show-undo' : ''}`}>
      <div className="user-bubble">
        {editing ? (
          <>
            <textarea
              ref={editRef}
              className="user-bubble-edit"
              rows={3}
              value={editDraft}
              onChange={(e) => onEditDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  onCancelEdit();
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  onCommitEdit();
                }
              }}
            />
            <div className="user-edit-actions">
              <button type="button" className="msg-link" onClick={onCancelEdit}>
                Cancel
              </button>
              <button type="button" className="msg-link msg-link-strong" onClick={onCommitEdit}>
                Save
              </button>
            </div>
          </>
        ) : (
          <>
            {text}
            {(images || []).map((src, j) => (
              <img key={j} src={src} alt="" className="mt-1.5 block max-h-24 max-w-[140px] rounded" />
            ))}
          </>
        )}
      </div>
      {!editing ? (
        <div className="user-bubble-foot">
          <button type="button" className="msg-link" disabled={running} onClick={onStartEdit}>
            Edit
          </button>
          {canUndo && !running ? (
            <button type="button" className="msg-link" onClick={onUndo}>
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SettingRow({ label, checked, onChange }) {
  return (
    <label className="mb-1.5 flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-[var(--vscode-foreground)]">
      <input
        type="checkbox"
        className="mt-0.5 shrink-0"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

function FileStrip({ fileChanges, canUndo, onReview, onUndoAll }) {
  const lastPath = fileChanges[fileChanges.length - 1]?.path;
  return (
    <div className="file-changes">
      <details className="file-changes-details" open>
        <summary>
          {fileChanges.length} File{fileChanges.length === 1 ? '' : 's'}
        </summary>
        <div className="fc-list">
          {fileChanges.map((f) => {
            const base = f.path.split(/[/\\]/).pop() || f.path;
            return (
              <button
                key={f.path}
                type="button"
                className="fc-row"
                title={f.path}
                onClick={() => onReview(f.path)}
              >
                <span className="fc-row-name truncate">{base}</span>
                <span className="fc-row-stats">
                  {f.added ? <span className="fc-add">+{f.added}</span> : null}
                  {f.removed ? <span className="fc-del">-{f.removed}</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      </details>
      <div className="fc-actions">
        <button type="button" className="link-btn" disabled={!canUndo} onClick={onUndoAll}>
          Undo All
        </button>
        <button type="button" className="btn-review" disabled={!lastPath} onClick={() => lastPath && onReview(lastPath)}>
          Review
        </button>
      </div>
    </div>
  );
}

function ChatList({ chats, activeChatId, onSelect, onDelete, onRename }) {
  const [filter, setFilter] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState('');
  const editRef = useRef(null);

  useEffect(() => {
    if (!editingId) return;
    editRef.current?.focus();
    editRef.current?.select();
  }, [editingId]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter((c) => (c.title || '').toLowerCase().includes(q));
  }, [chats, filter]);

  const beginEdit = (c, e) => {
    e?.stopPropagation();
    setEditingId(c.id);
    setDraft(c.title || '');
  };

  const commitEdit = (id) => {
    if (editingId !== id) return;
    const title = draft.trim() || 'New chat';
    onRename(id, title);
    setEditingId(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft('');
  };

  return (
  <div className="chat-drawer-list flex min-h-0 flex-1 flex-col gap-2">
      <input
        type="search"
        className="field chat-drawer-search"
        placeholder="Search chats…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        aria-label="Search chats"
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!filtered.length ? (
          <p className="chat-drawer-empty">No conversations</p>
        ) : (
          filtered.map((c) => {
            const active = c.id === activeChatId;
            const editing = editingId === c.id;
            return (
              <div
                key={c.id}
                role="button"
                tabIndex={editing ? -1 : 0}
                className={`chat-row${active ? ' chat-row-active' : ''}`}
                onClick={() => {
                  if (editing) return;
                  onSelect(c.id);
                }}
                onKeyDown={(e) => {
                  if (editing) return;
                  if (e.key === 'Enter') onSelect(c.id);
                }}
              >
                <div className="chat-row-main min-w-0 flex-1">
                  {editing ? (
                    <input
                      ref={editRef}
                      type="text"
                      className="chat-title-input"
                      value={draft}
                      maxLength={80}
                      onChange={(e) => setDraft(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitEdit(c.id);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          cancelEdit();
                        }
                      }}
                      onBlur={() => commitEdit(c.id)}
                    />
                  ) : (
                    <>
                      <div
                        className="chat-row-title"
                        title="Double-click to rename"
                        onDoubleClick={(e) => beginEdit(c, e)}
                      >
                        {c.title || 'New chat'}
                      </div>
                      <div className="chat-row-sub">{timeAgo(c.updatedAt)}</div>
                    </>
                  )}
                </div>
                <div className="chat-row-actions">
                  {!editing ? (
                    <button
                      type="button"
                      className="chat-row-btn"
                      title="Rename"
                      aria-label="Rename chat"
                      onClick={(e) => beginEdit(c, e)}
                    >
                      ✎
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="chat-row-btn chat-row-del"
                    title="Delete"
                    aria-label="Delete chat"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(c.id);
                    }}
                  >
                    ×
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
