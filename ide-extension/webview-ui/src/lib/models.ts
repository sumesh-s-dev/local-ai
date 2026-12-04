export function isMmprojName(file: string | null | undefined): boolean {
  const b = String(file || '').toLowerCase();
  return b.startsWith('mmproj') || b.includes('mmproj-');
}

export function guessMmprojForMain(
  mainFile: string,
  installedMmproj: { file: string }[] | null | undefined
): string {
  if (!mainFile || !installedMmproj?.length) return '';
  const key = String(mainFile).replace(/\.gguf$/i, '').slice(0, 16).toLowerCase();
  const hit =
    installedMmproj.find((m) => m.file.toLowerCase().includes(key.slice(0, 10))) ||
    installedMmproj.find((m) => /qwen3/.test(m.file) && /qwen3/.test(mainFile));
  return hit?.file || installedMmproj[0]?.file || '';
}

export function shortModelName(file: string | null | undefined): string {
  if (!file) return 'Models';
  return String(file)
    .replace(/\.gguf$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim()
    .slice(0, 32);
}

export function serverMetaForFile(
  file: string,
  serverModels: { file: string }[] | null | undefined
) {
  return (serverModels || []).find((m) => m.file === file);
}

export function formatParamCount(n: number | null | undefined): string {
  const v = Number(n) || 0;
  if (!v) return '';
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B params`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(0)}M params`;
  return `${v} params`;
}

export function formatBytesShort(n: number | null | undefined): string {
  const v = Number(n) || 0;
  if (!v) return '';
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)} GB`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)} MB`;
  return `${v} B`;
}

export function fileBaseName(p: string | null | undefined): string {
  const s = String(p || '');
  const i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
  return i >= 0 ? s.slice(i + 1) : s;
}