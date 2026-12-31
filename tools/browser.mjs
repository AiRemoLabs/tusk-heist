// Starts Chromium with the real GPU for the test and photo tools, on macOS, Windows and Linux.
// Install it once with `npx playwright-core install chromium`, or name another Chrome in CHROME_PATH.
import { chromium } from 'playwright-core'; import fs from 'fs';
const BASE = ['--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
export async function launch(args = []) {
  const executablePath = process.env.CHROME_PATH || chromium.executablePath(); if (!fs.existsSync(executablePath)) { console.error('Chromium is missing. Run: npx playwright-core install chromium'); process.exit(2); }
  return chromium.launch({ executablePath, headless: true, args: [...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), ...BASE, ...args] });
}
// Uses the dev server that is running, or starts one. Returns a function that stops what it started.
export async function serve(url) {
  if (await fetch(url).then(r => r.ok, () => false)) return async () => {};
  if (new URL(url).port !== '5199') { console.error('Nothing answers at ' + url); process.exit(2); } const { createServer } = await import('vite'), s = await createServer({ logLevel: 'error' }); await s.listen(); return () => s.close();
}
