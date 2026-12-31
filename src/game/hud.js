// Heads-up display, subtitles, world markers and the letterbox. Plain DOM.
import * as THREE from 'three';
import { clamp, dist, fmtDist } from './util.js';
import { injectStyle } from './style.js';
const V = new THREE.Vector3();
export const el = (cls, html = '', tag = 'div') => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; return e; };
export const uiRoot = () => { injectStyle(); let r = document.getElementById('ui'); if (!r) { r = el(''); r.id = 'ui'; document.body.append(r); } return r; };
export class Hud {
  constructor(G) {
    this.G = G; const r = this.root = uiRoot(), h = this.h = el('hud hid'); this.on = false;
    h.innerHTML = `<div class="hurt"></div><div class="dirhit"></div><div class="marks"></div><div class="obj"><div class="ch"></div><div class="tx"></div><div class="sub"></div></div><div class="map"><canvas width="344" height="344"></canvas></div><div class="life"><span><em style="font-style:normal">Health</em></span><div class="bar"><i></i></div></div><div class="herd"><div class="n"></div><div class="s"></div><div class="bar"><i></i></div><div class="extra"></div></div><div class="gun"><div class="sp big"></div><div class="am big"></div><div class="row"></div></div><div class="cross"><svg viewBox="-50 -50 100 100"><circle r="40"/><path d="M0-49V-31M0 49V31M-49 0H-31M49 0H31"/><circle class="d" r="2.6"/></svg></div><div class="hidden">Hidden</div><div class="hitm"></div><div class="prompts"></div><div class="busy hid"><span></span><div class="bar"><i></i></div></div>`;
    this.lbT = el('lb t'); this.lbB = el('lb b'); this.subs = el('subs'); this.fade = el('fade'); this.toastE = el('toast hid'); this.skip = el('skip', '<kbd>Space</kbd> Skip'); r.append(h, this.lbT, this.lbB, this.subs, this.skip, this.toastE, this.fade);
    const q = s => h.querySelector(s); this.q = { obj: q('.obj'), ch: q('.obj .ch'), tx: q('.obj .tx'), sub: q('.obj .sub'), map: q('.map canvas').getContext('2d'), life: q('.life'), hp: q('.life i'), herd: q('.herd'), hn: q('.herd .n'), hs: q('.herd .s'), hb: q('.herd .bar i'), hx: q('.herd .extra'), sp: q('.sp'), am: q('.am'), row: q('.gun .row'), cross: q('.cross'), hitm: q('.hitm'), pr: q('.prompts'), busy: q('.busy'), hurt: q('.hurt'), dir: q('.dirhit'), marks: q('.marks') };
    this.ring = this.q.cross.firstChild; this.hid = h.querySelector('.hidden'); this.marks = []; this.lines = []; this.cur = null; this.barks = []; this.cache = {}; this.hurtK = 0; this.hitK = 0; this.dirK = 0; this.spread = 10; this.mapT = 0; this.sense = 0;
  }
  text(e, k, v) { if (this.cache[k] !== v) { this.cache[k] = v; e.innerHTML = v; } }
  show(v) { this.on = v; this.h.classList.toggle('hid', !v); }
  letterbox(v) { this.root.classList.toggle('cine', v); }
  setFade(v) { this.fade.classList.toggle('on', v); }
  objective(ch, text, sub = '') { this.text(this.q.ch, 'ch', ch); if (this.cache.tx !== text) { this.text(this.q.tx, 'tx', text); this.q.obj.classList.remove('new'); void this.q.obj.offsetWidth; this.q.obj.classList.add('new'); } this.text(this.q.sub, 'sub', sub); this.q.obj.classList.toggle('hid', !text); }
  sub(t) { this.text(this.q.sub, 'sub', t); }
  // Radio and dialogue lines queue up; `now` replaces whatever is showing.
  line(who, text, dur, now) { const l = { who, text, t: Math.max(dur || clamp(text.length * 0.062, 2.2, 8), this.G.voices.length(who, text) + 0.35) }; this.G.voices.prepare(who, text); if (now) { this.lines = []; this.cur = null; } this.lines.push(l); }
  clearLine() { this.G.voices.hush(); this.lines = []; this.cur = null; this.text(this.subs, 'subs', ''); }
  get talking() { return !!this.cur || this.lines.length > 0; }
  toast(t, s = 2.6) { this.toastE.textContent = t; this.toastE.classList.remove('hid'); this.toastT = s; }
  bark(n, text) { if (!this.G.save.settings.subtitles) return; const e = el('bark', text); this.h.append(e); this.barks.push({ n, e, t: 2.4 }); }
  hit(down) { this.hitK = down ? 1.4 : 0.8; }
  hurt(from) { this.hurtK = 1; if (from) { this.dirK = 1; this.from = { x: from.x, z: from.z }; } }
  mark(i) { while (this.marks.length <= i) { const e = el('mk', '<i></i><span></span><u style="display:none"><b></b></u>'); this.q.marks.append(e); this.marks.push({ e, s: e.querySelector('span'), b: e.querySelector('u'), h: '', c: '' }); } return this.marks[i]; }
  // Timed text advances with the simulation, drawn or not: missions wait for people to finish speaking.
  tick(dt) {
    const { G } = this; if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.toastE.classList.add('hid');
    if (this.cur && (this.cur.t -= dt) <= 0) { this.cur = null; this.text(this.subs, 'subs', ''); } if (!this.cur && this.lines.length) { this.cur = this.lines.shift(); if (this.cur.who !== 'narr' && !G.cut.active) G.audio.radio(); G.voices.speak(this.cur.who, this.cur.text); } if (this.cur) this.text(this.subs, 'subs', G.save.settings.subtitles ? (this.cur.who && this.cur.who !== 'narr' ? `<b>${this.cur.who}</b>` : '') + this.cur.text : '');
  }
  update(dt) {
    const { G, q } = this, p = G.player; if (!this.on) return; const v = p.vehicle, st = (e, k, val) => { if (this.cache[k] !== val) { this.cache[k] = val; e.style.cssText = val; } };
    st(q.hp, 'hp', `transform:scaleX(${(p.health / p.maxHealth).toFixed(3)});background:${p.health < 35 ? 'var(--red)' : 'var(--ivory)'}`);
    this.hurtK = Math.max(0, this.hurtK - dt * 1.1); st(q.hurt, 'hu', `opacity:${Math.max(this.hurtK * 0.8, p.health < 35 ? 0.35 + 0.1 * Math.sin(G.time * 5) : 0).toFixed(2)}`); this.dirK = Math.max(0, this.dirK - dt * 1.2); if (this.dirK > 0) st(q.dir, 'dh', `opacity:${this.dirK.toFixed(2)};transform:rotate(${(-(Math.atan2(this.from.x - p.where.x, this.from.z - p.where.z) - G.cam.yaw)).toFixed(2)}rad)`); else st(q.dir, 'dh', 'opacity:0');
    this.text(q.sp, 'sp', v ? `${Math.round(Math.abs(v.body.speed) * 3.6)}<small>km/h</small>` : ''); q.sp.style.display = v ? '' : 'none'; const c = p.clip, showGun = v ? p.aim : p.item === 'rifle'; this.text(q.am, 'am', showGun ? `${p.reloading > 0 ? '<span style="opacity:.4">–</span>' : c.mag}<small>${c.reserve}</small>` : !v && p.item === 'torch' ? `<small>${p.light ? 'Torch' : 'Torch off'}</small>` : ''); this.text(q.row, 'row', `${p.flares} flares&ensp; ${p.crackers} firecrackers`);
    // Crosshair opens with movement.
    const w = p.gun, sp = 6 + (p.aim ? w.aimSpread : w.spread) * 700 + p.speed * (p.aim ? 1 : 2.5) + (p.cool > 0 ? 7 : 0); this.spread += (sp - this.spread) * Math.min(1, dt * 14); st(q.cross, 'cr', `opacity:${p.dead || (v && !p.aim) || (!v && p.item !== 'rifle') ? 0 : p.aim ? 1 : 0.75}`); const s = 34 + this.spread * 1.5; this.ring.style.width = this.ring.style.height = s.toFixed(1) + 'px'; this.ring.style.margin = `${(-s / 2).toFixed(1)}px`; if ((this.aimT = (this.aimT || 0) - dt) <= 0) { this.aimT = 0.07; this.foe = !p.dead && (v ? p.aim : p.item === 'rifle') && G.people.list.some(n => n.hostile && !n.down) ? G.combat.target() : null; this.foeAt = G.time; } q.cross.classList.toggle('hot', !!this.foe); this.hid.style.opacity = p.hidden ? 1 : 0; this.hitK = Math.max(0, this.hitK - dt * 3.6); st(q.hitm, 'hm', `opacity:${Math.min(1, this.hitK).toFixed(2)};transform:scale(${(1.5 - this.hitK * 0.3).toFixed(2)})`);
    // Herd panel.
    const h = G.missions.herd, live = h?.list.filter(e => !e.dead); if (live?.length) { const m = Math.max(h.stress, ...live.map(e => e.stress * 0.8)); q.herd.classList.remove('hid'); this.text(q.hn, 'hn', G.missions.herdName || `Herd of ${live.length}`); this.text(q.hs, 'hs', live.some(e => e.state === 'charge') ? 'Charging. Get clear.' : m > 0.7 ? 'Close to panic. Give them room.' : m > 0.4 ? 'Uneasy' : 'Calm'); st(q.hb, 'hb', `transform:scaleX(${m.toFixed(2)});background:${m > 0.7 ? 'var(--red)' : m > 0.4 ? 'var(--amber)' : 'var(--ivory)'}`); q.hb.parentElement.style.display = ''; } else { this.text(q.hn, 'hn', ''); this.text(q.hs, 'hs', ''); q.hb.parentElement.style.display = 'none'; q.herd.classList.toggle('hid', !G.missions.gauge); }
    const ga = G.missions.gauge; this.text(q.hx, 'hx', ga ? `${ga.label}<div class="bar"><i style="transform:scaleX(${clamp(ga.v, 0, 1).toFixed(2)});background:${ga.v < 0.35 ? 'var(--red)' : 'var(--ivory)'}"></i></div>` : '');
    const b = p.busy || (p.swimming && p.air); q.busy.classList.toggle('hid', !b); if (b) { this.text(q.busy.firstChild, 'by', b.label); q.busy.querySelector('i').style.transform = `scaleX(${b.t / b.time})`; }
    this.text(q.pr, 'pr', G.prompts.map(([k, t]) => `<div><kbd>${k}</kbd>${t}</div>`).join(''));
    this.markers(); for (const o of this.barks) { o.t -= dt; const s = this.project(V.set(o.n.pos.x, o.n.pos.y + 2.05, o.n.pos.z)); o.e.style.transform = 'translate(-50%,-100%)'; o.e.style.left = s.x + 'px'; o.e.style.top = s.y + 'px'; o.e.style.opacity = s.behind ? 0 : Math.min(1, o.t * 2); if (o.t <= 0) o.e.remove(); } this.barks = this.barks.filter(o => o.t > 0);
    this.mapT -= dt; if (this.mapT <= 0) { this.mapT = 0.05; const sp2 = v ? Math.abs(v.body.speed) : 0; this.mz = (this.mz || 1.5) + ((1.5 - Math.min(0.75, sp2 * 0.03)) - (this.mz || 1.5)) * 0.06; const w2 = p.where; G.map.draw(q.map, w2.x, w2.z, this.mz, G.cam.yaw + Math.PI, 344); const x = q.map; x.setTransform(1, 0, 0, 1, 172, 172); const a = G.cam.yaw + Math.PI; x.font = '600 24px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#f3ead8'; x.shadowColor = '#000'; x.shadowBlur = 5; x.fillText('N', Math.sin(a) * 152, -Math.cos(a) * 152); x.shadowBlur = 0; }
  }
  project(v) { const c = this.G.ctx.camera; v.project(c); const behind = v.z > 1; return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (0.5 - v.y * 0.5) * innerHeight, nx: v.x, ny: v.y, behind }; }
  markers() {
    const { G } = this, p = G.player.where; let i = 0; const put = (x, y, z, cls, label, edge, hp) => { V.set(x, y, z); const s = this.project(V); let off = s.behind || Math.abs(s.nx) > 0.94 || Math.abs(s.ny) > 0.9; if (off && !edge) return; let X = s.x, Y = s.y; if (off) { let nx = s.nx, ny = s.ny; if (s.behind) { nx = -nx; ny = -ny; if (Math.abs(ny) < 0.3) ny = -0.6; } const k = Math.max(Math.abs(nx) / 0.88, Math.abs(ny) / 0.8, 1e-3); if (k > 1 || s.behind) { nx /= k; ny /= k; } X = (nx * 0.5 + 0.5) * innerWidth; Y = (0.5 - ny * 0.5) * innerHeight; } const m = this.mark(i++), c = `mk ${cls}${off ? ' edge' : ''}`; if (m.c !== c) m.e.className = m.c = c; m.e.style.display = ''; m.e.style.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px)`; if (m.l !== label) m.s.textContent = m.l = label; const k = hp === undefined ? '' : Math.max(0, hp).toFixed(3); if (m.h !== k) { m.h = k; m.b.style.display = k ? '' : 'none'; m.b.firstChild.style.transform = `scaleX(${k || 1})`; m.b.classList.toggle('low', hp < 0.5); } };
    if (!G.missions.hideMarkers) {
      const t = G.missions.target; if (t && !t.hidden) { const d = dist(t, p), way = G.missions.route?.at(-1).s || 0; if (d > (t.r || 4)) put(t.x, (t.y ?? G.ground.heightAt(t.x, t.z)) + (t.up ?? 2.4), t.z, '', fmtDist(d) + (way > d * 1.25 + 30 ? ` · ${fmtDist(way)} by path` : ''), true); }
      const h = G.missions.herd; if (h) for (const e of h.list) if (!e.dead && dist(e.pos, p) < 140) put(e.pos.x, e.pos.y + e.h + 0.7, e.pos.z, `herd${e.state === 'charge' || e.stress > 0.65 ? ' hot' : ''}`, '', false);
      if (G.sense > 0) { for (const c of G.clues.list) if (!c.done && dist(c.pos, p) < 60) put(c.pos.x, c.pos.y + 0.35, c.pos.z, 'clue', dist(c.pos, p) < 14 ? c.label : '', false); }
      for (const n of G.people.list) if (n.hostile && !n.down && !n.arrested && !n.seated && (n.state === 'fight' || n.spotted) && dist(n.pos, p) < 90 && (n.seen || n.spotted || n.surrendered)) put(n.pos.x, n.pos.y + (n.crouch ? 1.55 : 2.05), n.pos.z, n === this.foe?.ref ? 'foe on' : 'foe', n.surrendered ? 'Surrendered' : '', false, n.surrendered ? undefined : n.health / n.maxHealth);
    }
    for (; i < this.marks.length; i++) this.marks[i].e.style.display = 'none';
  }
}
