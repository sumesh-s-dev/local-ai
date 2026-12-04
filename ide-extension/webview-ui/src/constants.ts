export const DEFAULT_SETTINGS = {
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
} as const;

export const SLASH_CMDS = [
  { label: '/explain', desc: 'Explain @file' },
  { label: '/fix', desc: 'Fix using @problems' },
  { label: '/compact', desc: 'Shrink history' },
  { label: '/clear', desc: 'New chat' },
] as const;

export const AT_BUILTINS = [
  { label: '@file', desc: 'Open editor file' },
  { label: '@problems', desc: 'Diagnostics' },
  { label: '@diff', desc: 'Git diff' },
  { label: '@git', desc: 'Git status' },
] as const;

export const PERF_PRESETS = {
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
} as const;

export function matchPerfPreset(settings: {
  effort?: string;
  maxTokens?: number;
  temperature?: number;
  think?: boolean;
} | null): string {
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