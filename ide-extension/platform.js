/** OS helpers — Windows, Linux, macOS. */
const path = require('path');
const { spawn, execFile } = require('child_process');
const { paths } = require('./llm-runtime');

function pythonBin() {
  return process.platform === 'win32' ? 'python' : 'python3';
}

function runServerCtl(args) {
  const script = path.join(paths().root, 'server-control.js');
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [script, ...(args || [])],
      { cwd: paths().root, timeout: 180000, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) reject(new Error(String(stderr || err.message).trim() || err.message));
        else resolve(String(stdout || '').trim());
      }
    );
  });
}

function openUrlInBrowser(url, preferChrome) {
  const u = String(url || '');
  if (!/^https?:\/\//i.test(u)) return 'Error: URL must start with http:// or https://';
  try {
    const vscode = require('vscode');
    vscode.env.openExternal(vscode.Uri.parse(u));
    return 'Opened in browser';
  } catch {
    /* not in VS Code */
  }
  if (process.platform === 'win32') {
    if (preferChrome) {
      const chrome = [
        process.env['PROGRAMFILES'] + '\\Google\\Chrome\\Application\\chrome.exe',
        process.env['PROGRAMFILES(X86)'] + '\\Google\\Chrome\\Application\\chrome.exe',
      ].filter(Boolean);
      for (const bin of chrome) {
        try {
          spawn(bin, [u], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
          return 'Opened in Chrome';
        } catch {}
      }
    }
    spawn('cmd', ['/c', 'start', '', u], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    return 'Opened in browser';
  }
  if (process.platform === 'darwin') {
    spawn('open', [u], { detached: true, stdio: 'ignore' }).unref();
    return 'Opened in browser';
  }
  const linuxBins = preferChrome
    ? ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'xdg-open']
    : ['xdg-open'];
  for (const bin of linuxBins) {
    try {
      spawn(bin, [u], { detached: true, stdio: 'ignore' }).unref();
      return `Opened (${bin})`;
    } catch {}
  }
  return 'Could not open browser';
}

function browserExists(bin) {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      resolve(false);
      return;
    }
    const check = process.platform === 'win32' ? 'where' : 'which';
    execFile(check, [bin], { windowsHide: true }, (err) => resolve(!err));
  });
}

module.exports = {
  pythonBin,
  runServerCtl,
  openUrlInBrowser,
  browserExists,
  isWin: process.platform === 'win32',
  isLinux: process.platform === 'linux',
  isMac: process.platform === 'darwin',
};