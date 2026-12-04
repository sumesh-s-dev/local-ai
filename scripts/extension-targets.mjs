#!/usr/bin/env node
/** Print VS Code–compatible extensions directories (one per line). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = os.homedir();

const REL = [
  '.cursor/extensions',
  '.vscode/extensions',
  '.vscode-oss/extensions',
  '.antigravity-ide/extensions',
  '.windsurf/extensions',
  '.codeium/windsurf/extensions',
  '.config/Code/User/extensions',
  '.config/Cursor/User/extensions',
  '.config/VSCodium/User/extensions',
  'Library/Application Support/Cursor/User/extensions',
  'Library/Application Support/Code/User/extensions',
  'Library/Application Support/VSCodium/User/extensions',
  'Library/Application Support/Windsurf/User/extensions',
  'AppData/Roaming/Cursor/User/extensions',
  'AppData/Roaming/Code/User/extensions',
  'AppData/Roaming/VSCodium/User/extensions',
  'AppData/Roaming/Windsurf/User/extensions',
];

const ensure = [
  path.join(home, '.cursor', 'extensions'),
  path.join(home, '.vscode', 'extensions'),
];

const bases = new Set();
for (const rel of REL) {
  const p = path.join(home, rel);
  if (fs.existsSync(p)) bases.add(p);
}
for (const p of ensure) {
  fs.mkdirSync(p, { recursive: true });
  bases.add(p);
}

for (const p of [...bases].sort()) {
  process.stdout.write(`${p}\n`);
}