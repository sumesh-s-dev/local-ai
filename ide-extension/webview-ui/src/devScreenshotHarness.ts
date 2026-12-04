/** Dev-only: drive UI states via ?scene= for README screenshots (not in production build). */

const MODEL = 'Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf';
const MMPROJ = 'mmproj-Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-BF16.gguf';

function fire(payload) {
  window.postMessage(payload, '*');
}

function baseModelsData() {
  return {
    type: 'modelsData',
    llmRoot: '/home/example/llm',
    activeMain: MODEL,
    activeMmproj: MMPROJ,
    activeLabel: MODEL,
    apiUrl: 'http://127.0.0.1:8081',
    server: { ctx: 24576, port: 8081, threads: 6, device: 'Vulkan1' },
    serverOnline: true,
    serverModels: [
      {
        id: `/models/${MODEL}`,
        file: MODEL,
        nCtx: 24576,
        nCtxTrain: 262144,
        nParams: 8953803264,
        sizeBytes: 5616076800,
        ftype: 'Q4_K - Medium',
        modalities: ['text', 'image', 'video'],
        multimodal: true,
        capabilities: ['multimodal'],
      },
    ],
    installed: {
      main: [{ file: MODEL, size: '5.63 GB' }],
      mmproj: [{ file: MMPROJ, size: '921.7 MB' }],
    },
    modelCount: 1,
    catalog: [
      {
        id: 'qwen35',
        label: 'Qwen 3.5 9B Q4_K_M + vision',
        mainFile: MODEL,
        mmprojFile: MMPROJ,
        installed: true,
        mainInstalled: true,
        mmprojInstalled: true,
        tags: ['vision', '9B'],
        sizeHint: 'On disk',
      },
    ],
    catalogSource: '/home/example/llm/model-catalog.json',
    catalogFetchedAt: Date.now(),
    recommend: { ctx: 24576, threads: 6 },
    system: { ramGb: 32, cpus: 12 },
  };
}

const scenes = {
  idle() {
    fire({ type: 'status', state: 'ready' });
    fire({ type: 'workspaceInfo', label: 'my-project' });
    fire({ type: 'capabilities', caps: { context: 24576, vision: true } });
    fire({ type: 'contextUsage', max: 24576, used: 1200, breakdown: { system: 165, tools: 420, conversation: 615 } });
    fire({ type: 'loadChat', activeId: 'demo', items: [] });
  },
  chat() {
    scenes.idle();
    fire({
      type: 'loadChat',
      activeId: 'demo',
      items: [
        { kind: 'user', text: 'Add a README section for local setup and list the models folder.' },
        {
          kind: 'ai',
          content:
            'I’ll add a short **Quick start** to `README.md` and document that weights go in `models/`.\n\n```markdown\n## Models\nPlace `.gguf` files in `models/`.\n```',
        },
        {
          kind: 'tool',
          name: 'edit_file',
          engageLine: 'Edited README.md',
          detail: '+12 −2 lines',
          path: 'README.md',
          status: 'ok',
        },
      ],
    });
    fire({ type: 'contextUsage', max: 24576, used: 5200, breakdown: { system: 165, tools: 1057, conversation: 3983 } });
  },
  setup() {
    scenes.idle();
    fire({ type: 'openSettings', tab: 'setup' });
    fire(baseModelsData());
  },
  models() {
    scenes.idle();
    fire(baseModelsData());
    fire({ type: 'openSettings', tab: 'models' });
  },
  running() {
    scenes.chat();
    fire({ type: 'engageBegin' });
    fire({
      type: 'assistantStart',
    });
    fire({ type: 'assistantDelta', content: 'Scanning the repo for existing README content…' });
    fire({
      type: 'externalSend',
      text: 'Also mention GitHub Pages.',
      displayText: 'Also mention GitHub Pages.',
    });
  },
  context() {
    scenes.chat();
    setTimeout(() => {
      document.querySelector('.ctx-meter')?.click();
    }, 400);
  },
  review() {
    scenes.chat();
    fire({
      type: 'loadChat',
      activeId: 'demo',
      items: [
        { kind: 'user', text: 'Implement cookies — move auth out of localStorage.' },
        {
          kind: 'ai',
          content: 'I updated **auth** to use httpOnly cookies and adjusted the login flow.',
        },
        {
          kind: 'file_edit',
          status: 'ok',
          path: 'src/utils/authTokenService.js',
          added: ['document.cookie = buildSessionCookie(token);'],
          removed: ['localStorage.setItem(TOKEN_KEY, token);'],
        },
      ],
    });
    fire({
      type: 'fileChanges',
      files: [
        { path: 'src/utils/authTokenService.js', added: 8, removed: 3 },
        { path: 'src/config/baseUrls.js', added: 2, removed: 0 },
      ],
    });
    fire({ type: 'undoState', canUndo: true, canRedo: false });
  },
};

export function maybeRunScreenshotHarness() {
  const scene = new URLSearchParams(location.search).get('scene');
  if (!scene || !scenes[scene]) return;
  document.documentElement.classList.add('screenshot-mode');
  requestAnimationFrame(() => {
    scenes[scene]();
  });
}