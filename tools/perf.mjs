// Real-time frame-rate check, one scene at a time. Run with nothing else using the GPU.
// node tools/perf.mjs [--dpr 1|2] [--quality high|medium|low] [--secs 4]
import { launch } from './browser.mjs';
const a = process.argv.slice(2), opt = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const dpr = +opt('dpr', 1), quality = opt('quality', 'high'), secs = +opt('secs', 4);
const b = await launch();
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: dpr });
  p.on('pageerror', e => console.log('PAGEERROR', e.message)); p.on('console', m => m.type() === 'error' && console.log('ERR', m.text().slice(0, 200)));
  const t0 = Date.now(); await p.goto(`http://localhost:${opt("port", 5199)}/play.html?quality=${quality}`); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  console.log(`dpr ${dpr} quality ${quality} load ${((Date.now() - t0) / 1000).toFixed(1)}s`, JSON.stringify(await p.evaluate(() => window.__boot)));
  const scenes = [['raid', "g.startMission('raid')"], ['dawn', "g.startMission('dawn')"], ['chase', "g.startMission('chase')"], ['grove', "g.startMission('grove')"], ['town', 'g.roam();g.teleport(560,622,1.57)'], ['village', 'g.roam();g.teleport(-200,520,-1.9)'], ['villageWest', 'g.roam();g.teleport(-384,446,2.2)'], ['forest', 'g.roam();g.teleport(-430,-110,-2)'], ['bridge', 'g.roam();g.teleport(-200,176,2.6)'], ['falls', 'g.roam();g.teleport(-846,-22,-2.8)'], ['swim', 'g.roam();g.teleport(-846,-30,3);g.G.player.pos.set(-856,-2,-44)'], ['hairpin', 'g.roam();g.teleport(600,-424,2.6)'], ['viewpoint', 'g.roam();g.teleport(714,-692,.2)']];
  const only = opt('only', '').split(',').filter(Boolean);
  for (const [name, js] of scenes.filter(s => !only.length || only.includes(s[0]))) {
    const r = await p.evaluate(async ([js, secs]) => {
      const g = __game; g.god(true); eval(js); g.skipCutscene(); await new Promise(r => setTimeout(r, 2000)); g.skipCutscene();
      const d = []; let last = performance.now(); const end = last + secs * 1000; g.key('KeyW', true);
      await new Promise(done => { let y = g.G.cam.yaw; const f = n => { d.push(n - last); last = n; g.look(y += 0.008); n < end ? requestAnimationFrame(f) : done(); }; requestAnimationFrame(f); });
      g.key('KeyW', false); d.shift(); d.sort((x, y) => x - y); const q = k => +d[Math.floor((d.length - 1) * k)].toFixed(1);
      return { fps: Math.round(1000 / (d.reduce((x, y) => x + y, 0) / d.length)), median: q(.5), p95: q(.95), worst: q(1), over20ms: d.filter(x => x > 20).length, n: d.length, calls: __info.calls, tris: +(__info.triangles / 1e6).toFixed(2) };
    }, [js, secs]);
    console.log(name.padEnd(8), JSON.stringify(r));
  }
} finally { await b.close(); }
