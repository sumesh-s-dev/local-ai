#!/usr/bin/env node
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/** Cross-platform llama-server on | off | status | restart (Windows, Linux, macOS). */
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn, execFile } = require('child_process');
const mc = require('./model-config.js');
const ROOT = mc.LLM_ROOT;
const SERVICE = 'qwen-llm.service';
function stateDir() {
    if (process.platform === 'win32') {
        const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
        return path.join(base, 'local-ai');
    }
    return path.join(os.homedir(), '.config', 'local-ai');
}
const PID_FILE = path.join(stateDir(), 'llama-server.pid');
const LOG_FILE = path.join(stateDir(), 'llama-server.log');
function findLlamaBin() {
    const names = process.platform === 'win32' ? ['llama-server.exe', 'llama-server'] : ['llama-server'];
    for (const name of names) {
        const p = path.join(ROOT, 'bin', name);
        if (fs.existsSync(p))
            return p;
    }
    return null;
}
function apiReady(port) {
    return new Promise((resolve) => {
        const req = http.get(`http://127.0.0.1:${port}/v1/models`, { timeout: 2000 }, (res) => {
            res.resume();
            resolve(res.statusCode === 200);
        });
        req.on('error', () => resolve(false));
        req.on('timeout', () => {
            req.destroy();
            resolve(false);
        });
    });
}
function readPid() {
    try {
        const n = parseInt(fs.readFileSync(PID_FILE, 'utf8').trim(), 10);
        return Number.isFinite(n) ? n : null;
    }
    catch {
        return null;
    }
}
function pidAlive(pid) {
    if (!pid)
        return false;
    try {
        process.kill(pid, 0);
        return true;
    }
    catch {
        return false;
    }
}
function execSystemctl(args) {
    return new Promise((resolve) => {
        execFile('systemctl', ['--user', ...args], (err) => resolve(!err));
    });
}
async function hasSystemdUnit() {
    if (process.platform !== 'linux')
        return false;
    return new Promise((resolve) => {
        execFile('systemctl', ['--user', 'list-unit-files', SERVICE], (err, stdout) => {
            resolve(!err && /qwen-llm\.service/.test(String(stdout || '')));
        });
    });
}
function buildArgs(spec) {
    const args = [
        '-m',
        spec.model,
        '--host',
        spec.host,
        '--port',
        String(spec.port),
        '--device',
        spec.device,
        '-ngl',
        String(spec.ngl),
        '-c',
        String(spec.ctx),
        '-np',
        '1',
        '-b',
        String(spec.batch),
        '-ub',
        String(spec.ubatch),
        '-fit',
        'on',
        '-fitt',
        '300',
        '-fa',
        'on',
        '-ctk',
        spec.ctk,
        '-ctv',
        spec.ctv,
        '--cache-reuse',
        String(spec.cacheReuse),
        '-t',
        String(spec.threads),
        '-tb',
        String(spec.threads),
        '--jinja',
        '--image-min-tokens',
        String(spec.imageMinTokens),
    ];
    if (spec.mmproj && fs.existsSync(spec.mmproj)) {
        args.push('--mmproj', spec.mmproj);
        if (spec.mmprojOnGpu)
            args.push('--no-mmproj-offload');
    }
    return args;
}
function spawnManaged() {
    const bin = findLlamaBin();
    if (!bin)
        throw new Error(`llama-server not found in ${path.join(ROOT, 'bin')}`);
    const spec = mc.serverLaunchSpec();
    if (!fs.existsSync(spec.model)) {
        throw new Error(`Model not found: ${spec.model}`);
    }
    fs.mkdirSync(stateDir(), { recursive: true });
    const logFd = fs.openSync(LOG_FILE, 'a');
    const child = spawn(bin, buildArgs(spec), {
        cwd: ROOT,
        detached: true,
        stdio: ['ignore', logFd, logFd],
        windowsHide: true,
        env: { ...process.env, LLAMA_DEVICE: spec.device },
    });
    child.unref();
    fs.writeFileSync(PID_FILE, String(child.pid), 'utf8');
    return child.pid;
}
function killManaged() {
    const pid = readPid();
    if (!pid)
        return false;
    if (process.platform === 'win32') {
        try {
            spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
        }
        catch { }
    }
    else {
        try {
            process.kill(pid, 'SIGTERM');
        }
        catch { }
    }
    try {
        fs.unlinkSync(PID_FILE);
    }
    catch { }
    return true;
}
async function cmdStatus() {
    const port = mc.loadModelConfig().server?.port || 8081;
    if (await apiReady(port)) {
        process.stdout.write('ready\n');
        return;
    }
    if (process.platform === 'linux' && (await hasSystemdUnit())) {
        const active = await execSystemctl(['is-active', '--quiet', SERVICE]);
        process.stdout.write(active ? 'on\n' : 'off\n');
        return;
    }
    if (pidAlive(readPid())) {
        process.stdout.write('on\n');
        return;
    }
    process.stdout.write('off\n');
}
async function cmdOn() {
    const port = mc.loadModelConfig().server?.port || 8081;
    if (await apiReady(port)) {
        process.stdout.write('ready\n');
        return;
    }
    if (process.platform === 'linux' && (await hasSystemdUnit())) {
        await execSystemctl(['start', SERVICE]);
    }
    else if (fs.existsSync(path.join(ROOT, 'qwen-toggle')) && process.platform !== 'win32') {
        await new Promise((resolve) => {
            execFile(path.join(ROOT, 'qwen-toggle'), ['on', '--no-browser'], () => resolve(undefined));
        });
    }
    else {
        killManaged();
        spawnManaged();
    }
    for (let i = 0; i < 90; i++) {
        if (await apiReady(port)) {
            process.stdout.write('ready\n');
            return;
        }
        await new Promise((r) => setTimeout(r, 500));
    }
    process.stdout.write('on\n');
}
async function cmdOff() {
    if (process.platform === 'linux' && (await hasSystemdUnit())) {
        await execSystemctl(['stop', SERVICE]);
    }
    else if (fs.existsSync(path.join(ROOT, 'qwen-toggle')) && process.platform !== 'win32') {
        await new Promise((resolve) => {
            execFile(path.join(ROOT, 'qwen-toggle'), ['off'], () => resolve(undefined));
        });
    }
    killManaged();
    process.stdout.write('off\n');
}
async function cmdRestart() {
    await cmdOff();
    await new Promise((r) => setTimeout(r, 800));
    await cmdOn();
}
async function main() {
    const cmd = (process.argv[2] || 'status').toLowerCase();
    if (cmd === 'status')
        await cmdStatus();
    else if (cmd === 'on')
        await cmdOn();
    else if (cmd === 'off')
        await cmdOff();
    else if (cmd === 'restart')
        await cmdRestart();
    else {
        console.error('Usage: node server-control.js status|on|off|restart');
        process.exit(1);
    }
}
main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
});
