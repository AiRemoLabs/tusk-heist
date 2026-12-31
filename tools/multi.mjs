// Several photos from one page load. node tools/multi.mjs <jobs.mjs> <outDir> [WxH]; jobs export default [[name, "js run before the photo"], ...]
import { launch } from './browser.mjs'; import path from 'path'; import { pathToFileURL } from 'url';
const [jobsFile, out, size = '960x600'] = process.argv.slice(2), [width, height] = size.split('x').map(Number);
const jobs = (await import(pathToFileURL(path.resolve(jobsFile)))).default, b = await launch(), p = await b.newPage({ viewport: { width, height } });
p.on('pageerror', e => console.log('[pageerror]', e.message)); p.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) console.log('[error]', m.text().slice(0, 600)); });
await p.goto('http://localhost:5199/play.html', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
await p.evaluate(() => { const g = window.g = __game, G = window.G = g.G; window.w = t => new Promise(r => setTimeout(r, t)); g.god(true); g.roam(); const c = G.ctx.camera, follow = G.cam.update; document.querySelector('.hud').style.display = 'none';
  window.view = (a, b) => { G.cam.update = a ? () => { const y = (q, i) => i ? q[1] : q[1]; c.position.set(...a); c.lookAt(...b); c.updateMatrixWorld(); } : follow; }; window.time = t => { G.settings.time = t; G.setTime(t); }; });
for (const [name, js] of jobs) { const r = await p.evaluate(`(async()=>{${js}})()`).catch(e => 'ERR ' + e.message); if (r !== undefined) console.log(name, JSON.stringify(r)); await p.screenshot({ path: path.join(out, name + '.png') }); }
await b.close();
