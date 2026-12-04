/** NVIDIA build.nvidia.com / NIM OpenAI-compatible catalog helpers. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');

const NVIDIA_ORIGIN = 'https://integrate.api.nvidia.com';
const USAGE_FILE = 'nvidia-model-usage.json';
const KEY_FILE = path.join(os.homedir(), '.config', 'local-ai', 'nvidia-api-key');

function normalizeNvidiaApiKey(raw) {
  if (raw == null) return '';
  let s = String(raw).replace(/\uFEFF/g, '').trim();
  if (!s) return '';
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  if (/^bearer\s+/i.test(s)) s = s.replace(/^bearer\s+/i, '').trim();
  if (s.startsWith('{')) {
    try {
      const j = JSON.parse(s);
      const k = j.api_key || j.apiKey || j.key || j.token || j.NVIDIA_API_KEY;
      if (k) s = String(k).trim();
    } catch {
      return '';
    }
  }
  s = s.replace(/\s+/g, '');
  if (/[{}[\]]/.test(s)) return '';
  if (s.length < 12) return '';
  return s;
}

function readKeyFile() {
  try {
    return normalizeNvidiaApiKey(fs.readFileSync(KEY_FILE, 'utf8'));
  } catch {
    return '';
  }
}

function writeKeyFile(key) {
  const dir = path.dirname(KEY_FILE);
  fs.mkdirSync(dir, { recursive: true });
  if (key) {
    fs.writeFileSync(KEY_FILE, `${key}\n`, { encoding: 'utf8', mode: 0o600 });
  } else {
    try {
      fs.unlinkSync(KEY_FILE);
    } catch {}
  }
}

async function resolveApiKey(secretGet) {
  const fromEnv = normalizeNvidiaApiKey(process.env.NVIDIA_API_KEY || process.env.NVAPI_KEY || '');
  if (fromEnv) return fromEnv;
  try {
    if (secretGet) {
      const fromSecret = normalizeNvidiaApiKey(await secretGet());
      if (fromSecret) return fromSecret;
    }
  } catch {}
  return readKeyFile();
}

const POPULAR_CHAT = new Set([
  'nvidia/nemotron-3.5-bolt-e4b',
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia/nemotron-3-super-120b-a12b',
  'nvidia/nemotron-3-nano-30b-a3b',
  'meta/llama-3.1-70b-instruct',
  'meta/llama-3.1-8b-instruct',
  'mistralai/mistral-large',
  'deepseek-ai/deepseek-r1',
  'google/gemma-3-12b-it',
]);

function authHeaders(apiKey) {
  const key = normalizeNvidiaApiKey(apiKey);
  return {
    Accept: 'application/json',
    ...(key ? { Authorization: `Bearer ${key}` } : {}),
  };
}

function httpsGetJson(urlPath, apiKey) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      `${NVIDIA_ORIGIN}${urlPath}`,
      {
        headers: authHeaders(apiKey),
        timeout: 20000,
      },
      (res) => {
        let data = '';
        res.on('data', (c) => {
          data += c;
        });
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`NVIDIA API HTTP ${res.statusCode}: ${data.slice(0, 180)}`));
            return;
          }
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('NVIDIA API timed out'));
    });
  });
}

function fetchNvidiaModels(apiKey) {
  return httpsGetJson('/v1/models', apiKey || '');
}

function validateNvidiaApiKey(apiKey) {
  const key = normalizeNvidiaApiKey(apiKey);
  if (!key) return Promise.reject(new Error('Invalid API key — paste the nvapi-… key from build.nvidia.com/settings (no JSON, no quotes).'));
  return fetchNvidiaModels(key).then(() => key);
}

function isSpecialtyModel(id) {
  return /embed|detector|gliner|rerank|safety-guard|nemoguard|calibration|ising|synthetic-video|nv-embed/i.test(
    String(id)
  );
}

function estimateBillions(id, meta) {
  const s = String(id).toLowerCase();
  const m =
    s.match(/(\d+(?:\.\d+)?)\s*b/) ||
    s.match(/-(\d+)b-/) ||
    s.match(/-(\d+)b$/);
  if (m) return Number(m[1]);
  if (/nano|bolt|e4b|1b|3b|4b/.test(s)) return 4;
  if (/8b|9b|12b|14b|15b/.test(s)) return 12;
  if (/30b|34b|32b/.test(s)) return 30;
  if (/70b|72b|49b/.test(s)) return 70;
  if (/120b|253b/.test(s)) return 120;
  if (/550b|1t|405b/.test(s)) return 200;
  if (meta?.context_window && meta.context_window > 200000) return 100;
  return 20;
}

function scoreModel(row, system) {
  const id = row.id;
  if (isSpecialtyModel(id)) return -50;
  const ramGb = Number(system?.ramGb) || 16;
  const gpuGb = Number(system?.gpuVramGb) || 0;
  const power = ramGb + gpuGb * 0.5;
  const paramsB = estimateBillions(id, row);
  let score = 50;
  if (row.supports_tools) score += 25;
  if (row.supports_thinking) score += 5;
  if (POPULAR_CHAT.has(id)) score += 15;
  if (paramsB <= 8 && power < 16) score += 20;
  else if (paramsB <= 30 && power < 24) score += 15;
  else if (paramsB <= 70 && power >= 16) score += 12;
  else if (paramsB > 70 && power >= 32) score += 18;
  else if (paramsB > 100 && power < 24) score -= 25;
  else if (paramsB > 70 && power < 16) score -= 15;
  if (/instruct|nemotron|llama|mistral|deepseek|qwen|gemma|kimi/i.test(id)) score += 8;
  return Math.round(score);
}

function fitLabel(score) {
  if (score >= 75) return 'recommended';
  if (score >= 55) return 'good';
  if (score >= 35) return 'ok';
  return 'heavy';
}

function loadUsage(llmRoot) {
  const p = path.join(llmRoot, USAGE_FILE);
  try {
    const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function recordUsage(llmRoot, modelId) {
  if (!modelId) return;
  const counts = loadUsage(llmRoot);
  counts[modelId] = (Number(counts[modelId]) || 0) + 1;
  try {
    fs.writeFileSync(path.join(llmRoot, USAGE_FILE), JSON.stringify(counts, null, 2), 'utf8');
  } catch {}
}

function enrichModels(rawList, system, usage) {
  const data = Array.isArray(rawList) ? rawList : rawList?.data || [];
  const rows = data
    .map((m) => {
      const id = m.id || '';
      const score = scoreModel(m, system);
      const useCount = Number(usage[id]) || 0;
      return {
        id,
        ownedBy: m.owned_by || '',
        contextWindow: m.context_window || null,
        supportsTools: Boolean(m.supports_tools),
        supportsThinking: Boolean(m.supports_thinking),
        modelType: m.model_type || '',
        specialty: isSpecialtyModel(id),
        score,
        fit: fitLabel(score),
        useCount,
        popular: POPULAR_CHAT.has(id),
      };
    })
  .filter((r) => r.id);

  const chat = rows.filter((r) => !r.specialty);
  chat.sort((a, b) => b.score - a.score || b.useCount - a.useCount || a.id.localeCompare(b.id));

  const byUse = [...chat].sort((a, b) => b.useCount - a.useCount || b.score - a.score);
  const mostUsed = byUse.filter((r) => r.useCount > 0).slice(0, 12);
  const leastUsed = [...chat]
    .filter((r) => r.useCount === 0)
    .sort((a, b) => a.score - b.score)
    .slice(0, 12);

  const recommended = chat.filter((r) => r.score >= 70).slice(0, 16);
  const pick =
    recommended[0]?.id ||
    chat[0]?.id ||
    'nvidia/nemotron-3.5-bolt-e4b';

  return {
    all: chat,
    allCatalog: rows,
    recommended,
    mostUsed,
    leastUsed,
    suggestedId: pick,
    liveCount: data.length,
    catalogUrl: 'https://build.nvidia.com/models',
    apiBase: `${NVIDIA_ORIGIN}/v1`,
  };
}

module.exports = {
  NVIDIA_ORIGIN,
  KEY_FILE,
  normalizeNvidiaApiKey,
  resolveApiKey,
  writeKeyFile,
  validateNvidiaApiKey,
  authHeaders,
  fetchNvidiaModels,
  enrichModels,
  loadUsage,
  recordUsage,
  isSpecialtyModel,
};
export {};