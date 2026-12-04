const fs = require('fs');
const path = require('path');
const vscode = require('vscode');

const { paths } = require('./llm-runtime');
const IDE_CTX_FILE = paths().ideCtx;

function getWorkspaceFolders() {
  return vscode.workspace.workspaceFolders || [];
}

function getWorkspaceRoots() {
  return getWorkspaceFolders().map((f) => f.uri.fsPath);
}

function getWorkspaceLabel() {
  const folders = getWorkspaceFolders();
  if (!folders.length) return 'No folder open';
  if (folders.length === 1) return folders[0].name;
  return folders.map((f) => f.name).join(' · ');
}

function getPrimaryRoot() {
  return getWorkspaceRoots()[0] || '';
}

function writeIdeContext() {
  const folders = getWorkspaceFolders();
  const ed = vscode.window.activeTextEditor;
  const primary = folders[0]?.uri.fsPath || '';
  let activeRelative = null;
  if (ed && primary && ed.document.uri.fsPath.startsWith(primary)) {
    activeRelative = path.relative(primary, ed.document.uri.fsPath);
  }
  const ctx = {
    version: 2026,
    host: vscode.env.appName || 'IDE',
    roots: folders.map((f) => ({ path: f.uri.fsPath, name: f.name })),
    primaryRoot: primary,
    activeFile: ed?.document.uri.fsPath || null,
    activeRelative,
    updatedAt: Date.now(),
  };
  try {
    fs.writeFileSync(IDE_CTX_FILE, JSON.stringify(ctx, null, 2));
  } catch {
    /* non-fatal */
  }
  return ctx;
}

function readIdeContextFile() {
  try {
    return JSON.parse(fs.readFileSync(IDE_CTX_FILE, 'utf8'));
  } catch {
    return null;
  }
}

module.exports = {
  IDE_CTX_FILE,
  getWorkspaceRoots,
  getWorkspaceLabel,
  getPrimaryRoot,
  writeIdeContext,
  readIdeContextFile,
};
export {};
