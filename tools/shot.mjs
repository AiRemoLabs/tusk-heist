// Screenshot a page with the real GPU.
// node tools/shot.mjs <url> <out.png> [--js "code run in page once ready"] [--wait ms] [--size 1440x900] [--timeout ms]
// Waits for window.__ready === true. Prints console errors, page errors and window.__info. Exit 1 on failure.
import { launch } from './browser.mjs';
import fs from 'fs'; import os from 'os'; import path from 'path';
const a = process.argv.slice(2), url = a[0], out = a[1];
const opt = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const [width, height] = opt('size', '1440x900').split('x').map(Number);
const b = await launch();
let bad = false;
try {
  const p = await b.newPage({ viewport: { width, height } });
  const seen = new Set(), log = s => { if (!seen.has(s) && seen.size < 25) { seen.add(s); console.log(s.slice(0, 1500)); } };
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') log(`[${m.type()}] ${m.text()}`); });
  p.on('pageerror', e => { bad = true; log('[pageerror] ' + (e.stack || e.message)); });
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__ready === true, null, { timeout: +opt('timeout', 45000) });
  const js = opt('js'); if (js) { const r = await p.evaluate(`(async()=>{${js}})()`); if (r !== undefined) console.log('js:', JSON.stringify(r)); }
  await p.waitForTimeout(+opt('wait', 1200));
  await p.screenshot({ path: out });
  const info = await p.evaluate(() => window.__info); if (info) console.log('info:', JSON.stringify(info));
  console.log('saved', out);
} catch (e) { bad = true; console.log('FAILED', e.message); } finally { await b.close(); }
process.exit(bad ? 1 : 0);
