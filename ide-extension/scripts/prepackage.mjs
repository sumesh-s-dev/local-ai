#!/usr/bin/env node
/** Copy LICENSE + README screenshots into the extension tree before `vsce package`. */
import { copyFile, cp, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extRoot = path.join(__dirname, '..');
const repoRoot = path.join(extRoot, '..');

await copyFile(path.join(repoRoot, 'LICENSE'), path.join(extRoot, 'LICENSE'));

const shotsSrc = path.join(repoRoot, 'docs', 'screenshots');
const shotsDest = path.join(extRoot, 'media', 'screenshots');
await mkdir(shotsDest, { recursive: true });
await cp(shotsSrc, shotsDest, { recursive: true, force: true });

const distIndex = path.join(extRoot, 'webview-ui', 'dist', 'index.html');
try {
  await import('node:fs/promises').then(({ access }) => access(distIndex));
} catch {
  console.error('Run `npm run build` from repo root first (webview dist missing).');
  process.exit(1);
}

console.log('prepackage: LICENSE, media/screenshots, webview dist OK');