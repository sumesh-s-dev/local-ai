/** Capture README screenshots — run `npm run dev` first, then `npm run screenshots`. */
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', '..', '..', 'docs', 'screenshots');
const BASE = 'http://localhost:5173';

const shots = [
  { file: '01-chat-idle.png', scene: 'idle', wait: 500 },
  { file: '02-agent-file-edit.png', scene: 'chat', wait: 600 },
  { file: '03-settings-setup.png', scene: 'setup', wait: 600 },
  { file: '04-settings-models.png', scene: 'models', wait: 800 },
  { file: '05-agent-running-queue.png', scene: 'running', wait: 700 },
  { file: '06-context-meter.png', scene: 'context', wait: 1000 },
  { file: '07-review-file-changes.png', scene: 'review', wait: 900 },
] as const;

async function main() {
  await mkdir(OUT, { recursive: true });
  const exe = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '/usr/bin/google-chrome-stable';
  const browser = await chromium.launch({ executablePath: exe, headless: true });
  const page = await browser.newPage({
    viewport: { width: 400, height: 760 },
    deviceScaleFactor: 2,
  });
  for (const { file, scene, wait } of shots) {
    await page.goto(`${BASE}/?scene=${scene}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(wait);
    await page.screenshot({ path: path.join(OUT, file), type: 'png' });
    console.log('wrote', file);
  }
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});