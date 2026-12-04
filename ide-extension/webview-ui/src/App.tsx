import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { post } from './vscode';
import { DEFAULT_SETTINGS, SLASH_CMDS, AT_BUILTINS, PERF_PRESETS, matchPerfPreset } from './constants';
import { chunkFeedItems, fileChangesFromItems, toolDisplayText } from './lib/feed';
import {
  isMmprojName,
  guessMmprojForMain,
  shortModelName,
  serverMetaForFile,
  formatParamCount,
  formatBytesShort,
  fileBaseName,
} from './lib/models';
import { compressImage } from './lib/image';
import { MarkdownContent } from './components/MarkdownContent';
import {
  ToolTraceLine,
  FileEditCard,
  FileEditGroup,
  ToolActivityGroup,
} from './components/FeedBlocks';
import { ContextMeter } from './components/ContextMeter';
import { UserMessage } from './components/UserMessage';
import { SettingRow } from './components/SettingRow';
import { FileStrip } from './components/FileStrip';
import { ChatList } from './components/ChatList';
import {
  IconPlus,
  IconAttach,
  IconMic,
  IconRecStop,
  IconSettings,
  IconSendUp,
  IconChatHistory,
} from './icons/ToolbarIcons';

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
  const [nvidiaKeyDraft, setNvidiaKeyDraft] = useState('');
  const [nvidiaKeyMsg, setNvidiaKeyMsg] = useState('');
  const [inferenceBackend, setInferenceBackend] = useState('local');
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
          if (m.inference?.backend) setInferenceBackend(m.inference.backend);
          if (m.inference?.backend === 'nvidia' && m.inference?.nvidiaModel) {
            const label = m.inference.nvidiaModel.replace(/^[^/]+\//, '');
            setActiveModelLabel(m.inference.nvidiaModel);
            setTitle(label.slice(0, 42));
          }
          if (m.serverModels?.[0]?.nCtx) setMaxCtx(Number(m.serverModels[0].nCtx) || maxCtx);
          break;
        }
        case 'nvidiaKeyStatus':
          setNvidiaKeyMsg(m.ok ? m.message || 'Key saved.' : m.message || 'Key error.');
          break;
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
                  <MarkdownContent text={it.content || ''} />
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
            <MarkdownContent text={stream.content || ''} />
          </div>
        ) : null}
        {pendingTools.map((t) => (
          <div key={t.id} className="tool-pending">
            <div className="tool-pending-label">Review before running</div>
            <b>{t.label}</b>
            {t.needsApproval ? (
              <div className="mt-1 flex flex-wrap gap-1">
                <button type="button" className="btn btn-primary" onClick={() => post('approve', { decision: 'approve' })}>
                  Approve
                </button>
                <button type="button" className="btn" onClick={() => post('approve', { decision: 'always' })}>
                  Always allow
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
            onReviewAll={() => post('reviewAllChanges')}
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
                  <div className="settings-section-title">Inference backend</div>
                  <p className="settings-hint mb-2">
                    Local <strong>llama-server</strong> on this PC, or{' '}
                    <a href="https://build.nvidia.com/models">NVIDIA NIM</a> cloud (free tier API key).
                  </p>
                  <div className="flex flex-wrap gap-1 mb-2">
                    <button
                      type="button"
                      className={`btn${inferenceBackend !== 'nvidia' ? ' btn-primary' : ''}`}
                      onClick={() => post('setInferenceBackend', { backend: 'local' })}
                    >
                      Local GGUF
                    </button>
                    <button
                      type="button"
                      className={`btn${inferenceBackend === 'nvidia' ? ' btn-primary' : ''}`}
                      onClick={() => post('setInferenceBackend', { backend: 'nvidia' })}
                    >
                      NVIDIA NIM cloud
                    </button>
                  </div>
                </section>

                <section className="settings-section">
                  <div className="settings-section-title">NVIDIA NIM catalog</div>
                  <p className="settings-hint mb-2">
                    Lists models from{' '}
                    <code className="text-[10px]">integrate.api.nvidia.com/v1/models</code>. Ranked for your RAM
                    {modelsData?.system?.gpuVramGb ? ` + ${modelsData.system.gpuVramGb} GB GPU` : ''}.
                    {' '}
                    <button type="button" className="msg-link" onClick={() => post('getModels')}>
                      Refresh
                    </button>
                  </p>
                  <label className="mb-2 flex flex-col gap-1 text-[11px] text-[var(--vscode-descriptionForeground)]">
                    API key (
                    <a href="https://build.nvidia.com/settings">build.nvidia.com/settings</a>)
                    <div className="flex flex-wrap gap-1">
                      <input
                        className="field min-w-0 flex-1"
                        type="password"
                        autoComplete="off"
                        placeholder={modelsData?.nvidia?.hasApiKey ? 'Key saved (paste to replace)' : 'nvapi-…'}
                        value={nvidiaKeyDraft}
                        onChange={(e) => setNvidiaKeyDraft(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                          post('saveNvidiaApiKey', { key: nvidiaKeyDraft.trim() });
                          setNvidiaKeyDraft('');
                        }}
                      >
                        Save key
                      </button>
                      <button type="button" className="btn" onClick={() => post('clearNvidiaApiKey')}>
                        Clear key
                      </button>
                    </div>
                  </label>
                  {nvidiaKeyMsg ? (
                    <p
                      className={`settings-hint mb-2${nvidiaKeyMsg.includes('invalid') || nvidiaKeyMsg.includes('rejected') || nvidiaKeyMsg.includes('Paste') ? ' text-[var(--vscode-errorForeground)]' : ''}`}
                    >
                      {nvidiaKeyMsg}
                    </p>
                  ) : null}
                  {modelsData?.nvidia?.error ? (
                    <p className="settings-hint text-[var(--vscode-errorForeground)]">{modelsData.nvidia.error}</p>
                  ) : null}
                  {!modelsData?.nvidia?.hasApiKey ? (
                    <p className="settings-hint">
                      Save an API key to chat (paste only the <code>nvapi-…</code> string — not JSON). Listing loads live
                      without a key.
                    </p>
                  ) : null}
                  {modelsData?.nvidia?.liveCount ? (
                    <p className="settings-hint mb-2">
                      Live from NVIDIA: <strong>{modelsData.nvidia.liveCount}</strong> models
                      {modelsData.nvidia.fetchedAt
                        ? ` · ${new Date(modelsData.nvidia.fetchedAt).toLocaleTimeString()}`
                        : ''}
                    </p>
                  ) : null}
                  {modelsData?.nvidia?.activeModel ? (
                    <p className="settings-hint mb-2">
                      Active cloud model: <code>{modelsData.nvidia.activeModel}</code>
                    </p>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-primary mb-2"
                    disabled={!modelsData?.nvidia?.suggestedId || modelBusy}
                    onClick={() => post('applySuggestedNvidia')}
                  >
                    Apply best fit for this PC
                  </button>

                  {modelsData?.nvidia?.recommended?.length ? (
                    <>
                      <div className="settings-section-title text-[12px]">Recommended for your system</div>
                      <div className="model-grid mb-3">
                        {modelsData.nvidia.recommended.map((row) => (
                          <div
                            key={row.id}
                            className={`model-card${row.id === modelsData.nvidia.activeModel ? ' active' : ''}`}
                          >
                            <div className="model-card-head">
                              <span className="model-card-title">{row.id.split('/').pop()}</span>
                              <span className="model-card-badge">{row.fit}</span>
                            </div>
                            <div className="model-card-meta">
                              {row.ownedBy}
                              {row.supportsTools ? ' · tools' : ''}
                              {row.useCount ? ` · used ${row.useCount}×` : ''}
                            </div>
                            <div className="model-card-file" title={row.id}>
                              {row.id}
                            </div>
                            <button
                              type="button"
                              className="btn btn-primary model-card-btn"
                              disabled={modelBusy || running || row.id === modelsData.nvidia.activeModel}
                              onClick={() => post('applyNvidiaModel', { modelId: row.id })}
                            >
                              {row.id === modelsData.nvidia.activeModel ? 'In use' : 'Use model'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : null}

                  {modelsData?.nvidia?.mostUsed?.length ? (
                    <>
                      <div className="settings-section-title text-[12px]">Most used (this install)</div>
                      <div className="model-grid mb-3">
                        {modelsData.nvidia.mostUsed.map((row) => (
                          <div key={`mu-${row.id}`} className="model-card">
                            <div className="model-card-head">
                              <span className="model-card-title">{row.id.split('/').pop()}</span>
                              <span className="model-card-badge">{row.useCount}×</span>
                            </div>
                            <div className="model-card-file">{row.id}</div>
                            <button
                              type="button"
                              className="btn model-card-btn"
                              disabled={modelBusy || running}
                              onClick={() => post('applyNvidiaModel', { modelId: row.id })}
                            >
                              Use
                            </button>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : null}

                  <div className="settings-section-title text-[12px]">
                    All models from NVIDIA (
                    {modelsData?.nvidia?.allCatalog?.length ?? modelsData?.nvidia?.all?.length ?? 0})
                  </div>
                  {!(modelsData?.nvidia?.allCatalog?.length || modelsData?.nvidia?.all?.length) ? (
                    <p className="settings-hint">Open this tab to load the catalog.</p>
                  ) : (
                    <div className="model-grid max-h-64 overflow-y-auto">
                      {(modelsData.nvidia.allCatalog || modelsData.nvidia.all).map((row) => (
                        <div
                          key={row.id}
                          className={`model-card${row.id === modelsData.nvidia.activeModel ? ' active' : ''}`}
                        >
                          <div className="model-card-head">
                            <span className="model-card-title">{row.id.split('/').pop()}</span>
                            <span className="model-card-badge">
                              {row.specialty ? 'specialty' : row.popular ? 'popular' : row.fit}
                            </span>
                          </div>
                          <div className="model-card-meta">
                            score {row.score}
                            {row.contextWindow ? ` · ctx ${Math.round(row.contextWindow / 1000)}k` : ''}
                          </div>
                          <div className="model-card-file">{row.id}</div>
                          <button
                            type="button"
                            className="btn model-card-btn"
                            disabled={modelBusy || running}
                            onClick={() => post('applyNvidiaModel', { modelId: row.id })}
                          >
                            Use
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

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
