#!/usr/bin/env node
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/** Shared model + server config for run_server.sh and the IDE extension. */
const fs = require('fs');
const path = require('path');
const os = require('os');
function readLlmRootMarker(file) {
    try {
        const p = fs.readFileSync(file, 'utf8').trim();
        if (p && fs.existsSync(path.join(p, 'model-config.js')))
            return path.resolve(p);
    }
    catch { }
    return null;
}
function resolveLlmRoot() {
    if (process.env.LLM_ROOT)
        return path.resolve(process.env.LLM_ROOT);
    const here = __dirname;
    if (fs.existsSync(path.join(here, 'model-config.js')))
        return here;
    if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
        const win = readLlmRootMarker(path.join(process.env.LOCALAPPDATA, 'local-ai', 'llm-root'));
        if (win)
            return win;
    }
    const marker = path.join(os.homedir(), '.config', 'local-ai', 'llm-root');
    const fromMarker = readLlmRootMarker(marker);
    if (fromMarker)
        return fromMarker;
    const home = path.join(os.homedir(), 'llm');
    if (fs.existsSync(path.join(home, 'model-config.js')))
        return home;
    return here;
}
const LLM_ROOT = resolveLlmRoot();
const MODELS_DIR = path.join(LLM_ROOT, 'models');
const CONFIG_FILE = path.join(LLM_ROOT, 'local-ai-models.json');
const CATALOG_FILE = path.join(LLM_ROOT, 'model-catalog.json');
const DEFAULT_INFERENCE = {
    backend: 'local',
    nvidiaModel: 'nvidia/nemotron-3.5-bolt-e4b',
};
const DEFAULT_SERVER = {
    ctx: 24576,
    port: 8081,
    host: '0.0.0.0',
    batch: 512,
    ubatch: 256,
    threads: 6,
    cacheReuse: 256,
    ngl: 99,
    ctk: 'q8_0',
    ctv: 'q8_0',
    mmprojOnGpu: true,
    imageMinTokens: 512,
    device: 'Vulkan1',
};
const DEFAULT_MAIN = 'Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf';
const DEFAULT_MMPROJ = 'mmproj-Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-BF16.gguf';
const DEFAULT_CATALOG = [
    {
        id: 'qwen35-9b-aggressive',
        label: 'Qwen 3.5 9B Q4_K_M + vision (this PC default)',
        mainFile: DEFAULT_MAIN,
        mmprojFile: DEFAULT_MMPROJ,
        tags: ['vision', '9B', 'local'],
        sizeHint: 'Drop your GGUF in ~/llm/models',
        notes: 'Your Hauhau multimodal stack — use when files are already on disk.',
    },
    {
        id: 'qwen25-7b-instruct',
        label: 'Qwen 2.5 7B Instruct Q4_K_M',
        mainFile: 'qwen2.5-7b-instruct-q4_k_m.gguf',
        mmprojFile: '',
        tags: ['text', '7B'],
        sizeHint: '~4.7 GB',
        downloadMain: 'https://huggingface.co/Qwen/Qwen2.5-7B-Instruct-GGUF/resolve/main/qwen2.5-7b-instruct-q4_k_m.gguf',
        notes: 'Strong all-round instruct model; good from 16 GB RAM.',
    },
    {
        id: 'llama32-3b',
        label: 'Llama 3.2 3B Instruct Q4_K_M',
        mainFile: 'Llama-3.2-3B-Instruct-Q4_K_M.gguf',
        mmprojFile: '',
        tags: ['text', '3B', 'fast'],
        sizeHint: '~2.0 GB',
        downloadMain: 'https://huggingface.co/bartowski/Llama-3.2-3B-Instruct-GGUF/resolve/main/Llama-3.2-3B-Instruct-Q4_K_M.gguf',
        notes: 'Lightweight; handy for quick tasks on modest RAM.',
    },
    {
        id: 'smollm2-17b',
        label: 'SmolLM2 1.7B Instruct Q4_K_M',
        mainFile: 'smollm2-1.7b-instruct-q4_k_m.gguf',
        mmprojFile: '',
        tags: ['text', 'small', 'fast'],
        sizeHint: '~1.1 GB',
        downloadMain: 'https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF/resolve/main/smollm2-1.7b-instruct-q4_k_m.gguf',
        notes: 'Tiny open model for testing or very low RAM.',
    },
    {
        id: 'phi3-mini',
        label: 'Phi-3 mini 4k Instruct Q4',
        mainFile: 'Phi-3-mini-4k-instruct-q4.gguf',
        mmprojFile: '',
        tags: ['text', '3.8B'],
        sizeHint: '~2.3 GB',
        downloadMain: 'https://huggingface.co/microsoft/Phi-3-mini-4k-instruct-gguf/resolve/main/Phi-3-mini-4k-instruct-q4.gguf',
        notes: 'Microsoft Phi-3 mini; solid reasoning for size.',
    },
    {
        id: 'custom-url',
        label: 'Custom GGUF (paste URL below)',
        mainFile: '',
        mmprojFile: '',
        tags: ['custom'],
        notes: 'Any direct .gguf link (Hugging Face → file → Copy download link).',
    },
];
function mergeBuiltinCatalog(catalog) {
    const list = Array.isArray(catalog) ? [...catalog] : [];
    const ids = new Set(list.map((c) => c.id));
    const custom = DEFAULT_CATALOG.find((c) => c.id === 'custom-url');
    if (custom && !ids.has('custom-url'))
        list.push({ ...custom });
    return list;
}
function ensureCatalogFile() {
    if (fs.existsSync(CATALOG_FILE))
        return;
    writeJson(CATALOG_FILE, { version: 1, catalog: DEFAULT_CATALOG.filter((c) => c.id !== 'custom-url') });
}
function loadCatalogFileEntries() {
    ensureCatalogFile();
    const raw = readJson(CATALOG_FILE, { catalog: [] });
    if (Array.isArray(raw))
        return raw;
    return Array.isArray(raw.catalog) ? raw.catalog : [];
}
function readJson(file, fallback) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    }
    catch {
        return fallback;
    }
}
function writeJson(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}
function healActiveModel(cfg) {
    const mainPath = path.join(MODELS_DIR, path.basename(cfg.activeMain));
    if (fs.existsSync(mainPath))
        return cfg;
    const installed = listInstalledModels();
    if (!installed.main.length)
        return cfg;
    const next = {
        ...cfg,
        activeMain: installed.main[0].file,
        activeMmproj: guessMmproj(installed.main[0].file) || '',
    };
    writeJson(CONFIG_FILE, next);
    return next;
}
function loadModelConfig() {
    fs.mkdirSync(MODELS_DIR, { recursive: true });
    if (!fs.existsSync(CONFIG_FILE)) {
        writeJson(CONFIG_FILE, {
            version: 1,
            activeMain: DEFAULT_MAIN,
            activeMmproj: DEFAULT_MMPROJ,
            inference: { ...DEFAULT_INFERENCE },
            server: { ...DEFAULT_SERVER },
            catalog: DEFAULT_CATALOG,
        });
    }
    const raw = readJson(CONFIG_FILE, {});
    const mergedCatalog = mergeBuiltinCatalog(Array.isArray(raw.catalog) && raw.catalog.length ? raw.catalog : DEFAULT_CATALOG);
    let cfg = {
        version: 1,
        activeMain: raw.activeMain || DEFAULT_MAIN,
        activeMmproj: raw.activeMmproj ?? DEFAULT_MMPROJ,
        catalogUrl: raw.catalogUrl || '',
        inference: { ...DEFAULT_INFERENCE, ...(raw.inference || {}) },
        server: { ...DEFAULT_SERVER, ...(raw.server || {}) },
        catalog: mergedCatalog,
    };
    if (JSON.stringify(mergedCatalog) !== JSON.stringify(raw.catalog || [])) {
        writeJson(CONFIG_FILE, cfg);
    }
    cfg = healActiveModel(cfg);
    return cfg;
}
function saveModelConfig(partial) {
    const cur = loadModelConfig();
    const next = {
        ...cur,
        ...partial,
        server: { ...cur.server, ...(partial.server || {}) },
        inference: { ...cur.inference, ...(partial.inference || {}) },
    };
    writeJson(CONFIG_FILE, next);
    return next;
}
function isMmprojFile(name) {
    const b = path.basename(name).toLowerCase();
    return b.startsWith('mmproj') || b.includes('mmproj-');
}
function listInstalledModels() {
    fs.mkdirSync(MODELS_DIR, { recursive: true });
    const files = fs.readdirSync(MODELS_DIR).filter((f) => f.endsWith('.gguf'));
    const main = [];
    const mmproj = [];
    for (const f of files) {
        const full = path.join(MODELS_DIR, f);
        let bytes = 0;
        try {
            bytes = fs.statSync(full).size;
        }
        catch { }
        const row = { file: f, path: full, bytes };
        if (isMmprojFile(f))
            mmproj.push(row);
        else
            main.push(row);
    }
    main.sort((a, b) => a.file.localeCompare(b.file));
    mmproj.sort((a, b) => a.file.localeCompare(b.file));
    return { main, mmproj, modelsDir: MODELS_DIR };
}
function guessMmproj(mainFile) {
    const base = String(mainFile || '').replace(/\.gguf$/i, '');
    const key = base.replace(/^.*[/\\]/, '').slice(0, 24);
    const { mmproj } = listInstalledModels();
    const hit = mmproj.find((m) => m.file.includes(key.slice(0, 12))) ||
        mmproj.find((m) => /qwen3\.5|qwen3_5/i.test(m.file) && /qwen3\.5|qwen3_5/i.test(mainFile)) ||
        mmproj[0];
    return hit?.file || '';
}
function getActiveModelPaths() {
    const cfg = loadModelConfig();
    const mainPath = path.join(MODELS_DIR, path.basename(cfg.activeMain));
    let mmprojPath = '';
    if (cfg.activeMmproj) {
        const p = path.join(MODELS_DIR, path.basename(cfg.activeMmproj));
        if (fs.existsSync(p))
            mmprojPath = p;
    }
    return {
        main: mainPath,
        mmproj: mmprojPath,
        mainFile: path.basename(cfg.activeMain),
        mmprojFile: mmprojPath ? path.basename(mmprojPath) : '',
        server: cfg.server,
        config: cfg,
    };
}
function formatBytes(n) {
    const v = Number(n) || 0;
    if (v >= 1e9)
        return `${(v / 1e9).toFixed(2)} GB`;
    if (v >= 1e6)
        return `${(v / 1e6).toFixed(1)} MB`;
    return `${v} B`;
}
function detectSystemProfile() {
    const ramGb = Math.round((os.totalmem() / 1073741824) * 10) / 10;
    const cpus = os.cpus()?.length || 4;
    return {
        ramGb,
        cpus,
        arch: os.arch(),
        platform: process.platform,
        hostname: os.hostname(),
        llmRoot: LLM_ROOT,
        modelsDir: MODELS_DIR,
    };
}
function recommendServerSettings(profile) {
    const p = profile || detectSystemProfile();
    const { ramGb, cpus } = p;
    const threads = Math.max(2, Math.min(Math.max(1, cpus - 2), 12));
    let ctx = 8192;
    if (ramGb >= 48)
        ctx = 32768;
    else if (ramGb >= 32)
        ctx = 28672;
    else if (ramGb >= 24)
        ctx = 24576;
    else if (ramGb >= 16)
        ctx = 16384;
    else if (ramGb >= 12)
        ctx = 12288;
    let device = 'Vulkan1';
    if (process.platform === 'win32')
        device = process.env.LLAMA_DEVICE || 'CPU';
    else if (process.platform === 'darwin')
        device = process.env.LLAMA_DEVICE || 'Metal';
    else
        device = process.env.LLAMA_DEVICE || 'Vulkan1';
    return {
        ctx,
        threads,
        batch: ramGb >= 16 ? 512 : 256,
        ubatch: ramGb >= 16 ? 256 : 128,
        ngl: ramGb >= 12 ? 99 : Math.min(40, 99),
        device,
        mmprojOnGpu: ramGb >= 12,
        cacheReuse: 256,
        port: DEFAULT_SERVER.port,
        host: DEFAULT_SERVER.host,
        ctk: DEFAULT_SERVER.ctk,
        ctv: DEFAULT_SERVER.ctv,
        imageMinTokens: DEFAULT_SERVER.imageMinTokens,
    };
}
function catalogWithStatus(entries, installed) {
    const list = Array.isArray(entries) ? entries : entries?.catalog || [];
    const mainSet = new Set((installed?.main || []).map((m) => m.file));
    const mmSet = new Set((installed?.mmproj || []).map((m) => m.file));
    return list.map((c) => {
        const needsMain = Boolean(c.mainFile);
        const mainInstalled = !needsMain || mainSet.has(c.mainFile);
        const mmprojInstalled = !c.mmprojFile || mmSet.has(c.mmprojFile);
        return {
            ...c,
            mainInstalled,
            mmprojInstalled,
            installed: mainInstalled && mmprojInstalled && needsMain,
            canDownload: Boolean(c.downloadMain || c.downloadMmproj),
        };
    });
}
function serverLaunchSpec() {
    const { main, mmproj } = getActiveModelPaths();
    const s = loadModelConfig().server;
    return {
        model: main,
        mmproj: mmproj || '',
        host: s.host || '127.0.0.1',
        port: Number(s.port) || 8081,
        device: s.device || 'CPU',
        ctx: Number(s.ctx) || 8192,
        batch: Number(s.batch) || 512,
        ubatch: Number(s.ubatch) || 256,
        threads: Number(s.threads) || 4,
        cacheReuse: Number(s.cacheReuse) || 256,
        ngl: Number(s.ngl) ?? 99,
        ctk: s.ctk || 'q8_0',
        ctv: s.ctv || 'q8_0',
        mmprojOnGpu: s.mmprojOnGpu !== false,
        imageMinTokens: Number(s.imageMinTokens) || 512,
    };
}
function shellEnv() {
    const { main, mmproj } = getActiveModelPaths();
    const s = loadModelConfig().server;
    const lines = [
        `MODEL=${shQuote(main)}`,
        `MMPROJ=${shQuote(mmproj || '')}`,
        `CTX=${s.ctx}`,
        `PORT=${s.port}`,
        `HOST=${shQuote(s.host)}`,
        `BATCH=${s.batch}`,
        `UBATCH=${s.ubatch}`,
        `THREADS=${s.threads}`,
        `CACHE_REUSE=${s.cacheReuse}`,
        `NGL=${s.ngl}`,
        `CTK=${shQuote(s.ctk)}`,
        `CTV=${shQuote(s.ctv)}`,
        `MMPROJ_ON_GPU=${s.mmprojOnGpu ? '1' : '0'}`,
        `IMAGE_MIN_TOKENS=${s.imageMinTokens}`,
        `LLAMA_DEVICE=${shQuote(s.device)}`,
    ];
    return lines.join('\n');
}
function shQuote(v) {
    return `'${String(v).replace(/'/g, `'\\''`)}'`;
}
function findLlamaBinPath() {
    const names = process.platform === 'win32' ? ['llama-server.exe', 'llama-server'] : ['llama-server'];
    for (const name of names) {
        const p = path.join(MODELS_DIR, '..', 'bin', name);
        const full = path.resolve(p);
        if (fs.existsSync(full))
            return full;
    }
    return '';
}
function publicSnapshot() {
    const cfg = loadModelConfig();
    const installed = listInstalledModels();
    const active = getActiveModelPaths();
    const system = detectSystemProfile();
    const recommend = recommendServerSettings(system);
    return {
        llmRoot: LLM_ROOT,
        inference: cfg.inference || { ...DEFAULT_INFERENCE },
        activeMain: cfg.activeMain,
        activeMmproj: cfg.activeMmproj || '',
        server: cfg.server,
        apiUrl: `http://127.0.0.1:${cfg.server.port || 8081}`,
        catalogUrl: cfg.catalogUrl || '',
        catalogFile: CATALOG_FILE,
        catalog: [],
        installed: {
            main: installed.main.map((m) => ({ file: m.file, size: formatBytes(m.bytes) })),
            mmproj: installed.mmproj.map((m) => ({ file: m.file, size: formatBytes(m.bytes) })),
        },
        modelsDir: MODELS_DIR,
        mainExists: fs.existsSync(active.main),
        mmprojExists: Boolean(active.mmproj),
        activeLabel: path.basename(cfg.activeMain),
        hasServer: Boolean(findLlamaBinPath()),
        hasToggle: fs.existsSync(path.join(LLM_ROOT, 'qwen-toggle')) || fs.existsSync(path.join(LLM_ROOT, 'server-control.js')),
        platform: process.platform,
        modelCount: installed.main.length,
        system,
        recommend,
    };
}
if (require.main === module) {
    const cmd = process.argv[2];
    if (cmd === 'shell-env') {
        process.stdout.write(shellEnv());
        process.exit(0);
    }
    if (cmd === 'json') {
        console.log(JSON.stringify(publicSnapshot(), null, 2));
        process.exit(0);
    }
    console.error('Usage: model-config.js shell-env|json');
    process.exit(1);
}
module.exports = {
    LLM_ROOT,
    MODELS_DIR,
    CONFIG_FILE,
    CATALOG_FILE,
    DEFAULT_SERVER,
    DEFAULT_INFERENCE,
    DEFAULT_CATALOG,
    loadModelConfig,
    saveModelConfig,
    listInstalledModels,
    guessMmproj,
    getActiveModelPaths,
    publicSnapshot,
    isMmprojFile,
    formatBytes,
    detectSystemProfile,
    recommendServerSettings,
    catalogWithStatus,
    mergeBuiltinCatalog,
    ensureCatalogFile,
    loadCatalogFileEntries,
    readJson,
    serverLaunchSpec,
    findLlamaBinPath,
};
