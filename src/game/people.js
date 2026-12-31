// Everyone who is not the player: villagers, townsfolk and the poachers, with the poachers' AI.
import { TOWN, townDist } from '../world/buildings/plan.js';
import * as THREE from 'three';
import { findPath } from './pathing.js';
import { createBicycle, SADDLE, BASE } from '../actors/bicycle.js'; import { createScooter, SCOOT_SADDLE, SCOOT_BASE } from '../actors/scooter.js';
import { clamp, damp, dampAngle, wrap, dist, headingTo, pick } from './util.js';

const eye = new THREE.Vector3(), chest = new THREE.Vector3(), DIR = new THREE.Vector3(), GRAV = 9.81;
const BARKS = {
  spot: ['Forest officer! Over there!', 'He is here. Shoot!', 'Someone is in the trees!'], suspect: ['Who is that?', 'Did you hear something?', 'Wait. Listen.'],
  lost: ['I lost him.', 'Spread out. Look around.'], flank: ['Go around, go around!', 'Keep him busy, I am moving.'], give: ['Enough! I give up!', 'Do not shoot. I am done.', 'Please, it was only for the money.'], down: ['He is down!', 'They got Biju!'], calm: ['Probably just a boar.', 'Nothing. Go back to the fire.'],
};
// Every look the game uses. Building one takes up to half a second, so boot makes them all behind the loading screen.
export const CAST = { poacher: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], villager: [1, 2, 3, 4, 5, 6, 7, 10, 11, 12], towns: [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12], boss: [1], buyer: [1] };
export const NAMED = [['villager', 8], ['villager', 9], ['towns', 8]]; // Kelu, Ammini, Suku
const KEEP = 16, LOOK = 11; // metres the gunmen keep from the officer in a fight, and when looking for him
const RIDERS = [3, 6, 2, 12]; // looks in trousers, for jogging and cycling
// A point `s` metres along a closed round, with its heading.
function spot(r, s) { s = ((s % r.total) + r.total) % r.total; let a = 0, b = r.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (r[m].s <= s) a = m; else b = m - 1; } const p = r[a], q = r[(a + 1) % r.length], l = (a + 1 < r.length ? q.s : r.total) - p.s || 1, t = (s - p.s) / l; return { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, h: Math.atan2(q.x - p.x, q.z - p.z), w: p.w }; }
export class People {
  constructor(G, make) { this.G = G; this.make = make; this.list = []; this.cast = {}; this.tokens = 0; }
  add(role, x, z, h = 0, o = {}) {
    const actor = this.make({ role, seed: o.seed ?? this.next(role) }), s = o.exact ? { x, z } : this.G.ground.free(x, z, 0.45), hostile = role === 'poacher' || role === 'boss' || !!o.hostile, boss = role === 'boss';
    const n = { role, actor, root: actor.root, pos: actor.root.position, heading: h, speed: 0, want: 0, wantH: h, vx: 0, vz: 0, vy: 0, hostile, boss, health: boss ? 220 : 80, state: o.state || 'patrol', aware: 0, t: 0, think: Math.random() * 0.3, cool: 1 + Math.random(), burst: 0, down: false, surrendered: false, arrested: false, anchor: { x: s.x, z: s.z, r: o.roam ?? 9 }, skill: o.skill ?? 1, nerve: Math.random(), dest: null, cover: null, last: null, lost: 0, stay: !!o.stay, target: o.target || null, group: o.group || '', idle: Math.random() * 4, name: o.name, crouch: false, aim: false, stuck: 0, weapon: hostile ? (o.weapon || 'rifle') : null, noGiveUp: !!o.noGiveUp, bark: 0, cheer: false, wave: o.wave, sight: o.sight ?? 1 };
    n.fatal = role === 'poacher' && !n.noGiveUp && 'ABW'.includes(n.group || '-'); n.maxHealth = n.health; n.pos.set(s.x, this.G.ground.heightAt(s.x, s.z, 0), s.z); actor.root.rotation.y = h; actor.set({ weapon: n.weapon, speed: 0 }); this.G.ctx.scene.add(actor.root); this.list.push(n); return n;
  }
  // Daily life in the village: people walking and jogging round the streets, cyclists doing laps, and others sitting on their verandas.
  village(S) {
    const L = S.rounds, put = (k, at, o, seed) => { const r = L[k % L.length], q = spot(r, at * r.total), n = this.add('villager', q.x, q.z, 0, { seed, exact: true }); n.life = true; n.loop = r; n.s = at * r.total; n.lat = 0; Object.assign(n, o); n.heading = n.wantH = q.h + (n.dir < 0 ? Math.PI : 0); n.root.rotation.y = n.heading; return n; };
    if (L.length) {
      for (let i = 0; i < 24; i++) put(i, (i * .37 + .12) % 1, { dir: i % 3 === 1 ? -1 : 1, pace: 1.15 + (i * 7 % 5) * .07 });
      for (let i = 0; i < 3; i++) put(i * 2, .55 + i * .15, { dir: 1, pace: 2.9 }, RIDERS[i]);
      for (let i = 0; i < 8; i++) this.mount(put([0, 2, 3, 1, 4, 5, 6, 7][i], (i * .29 + .3) % 1, { dir: i % 4 === 3 ? -1 : 1, pace: 3.1 + i % 5 * .25 }, RIDERS[(i + 2) % RIDERS.length]));
      for (let i = 0; i < 4; i++) this.mount(put([3, 1, 5, 6][i], .1 + i * .23, { dir: i === 2 ? -1 : 1, pace: 5.2 + i * .4 }, RIDERS[i]), i);
    }
    for (const c of S.sitters) { const n = this.add('villager', c.x, c.z, c.rot, { exact: true, stay: true }); n.life = true; n.seated = 'chair'; n.pos.y = c.y; n.actor.set({ seated: 'chair', weapon: null }); }
  }
  // Puts somebody on a bicycle, or on a scooter of the given colour.
  mount(n, scooter = -1) { const s = scooter >= 0; n.cycle = s ? createScooter(scooter) : createBicycle(); n.motor = s; n.saddle = s ? SCOOT_SADDLE : SADDLE; n.root.add(n.cycle.root); n.rolled = n.crank = n.steer = 0; n.pos.y += n.saddle; n.actor.set({ seated: s ? 'scooter' : 'cycle', crank: 0, steer: 0, weapon: null }); return n; }
  // Free roam only: riders going to the market by one road and home by the other.
  tour(r) {
    if (!r) return; for (let i = 0; i < 14; i++) { const dir = i % 3 === 1 ? -1 : 1, s = (i / 14 + .02) % 1 * r.total, q = spot(r, s), n = this.add(i % 2 ? 'towns' : 'villager', q.x, q.z, 0, { seed: RIDERS[i % RIDERS.length], exact: true }); Object.assign(n, { life: true, touring: true, loop: r, s, lat: 0, dir }); n.heading = n.wantH = q.h + (dir < 0 ? Math.PI : 0); n.root.rotation.y = n.heading; const m = i % 5 !== 4; n.pace = m ? 7 + i % 4 * .7 : 3.6; this.mount(n, m ? i : -1); }
  }
  // The market: people at work and buying in the shops, at the stalls, talking and strolling on the pavement. `lift` is the height of the pavement.
  market(M) {
    const role = i => i % 3 === 1 ? 'villager' : 'towns';
    M.inside.forEach((c, i) => { const n = this.add(role(i), c.x, c.z, c.rot, { exact: true, stay: true }), sits = c.job === 'diner' || c.job === 'clerk'; n.life = n.market = true; n.job = c.job; n.spots = c.spots; n.floor = c.y; n.face = c.rot; n.seated = sits ? 'chair' : 'stand'; n.pos.y = c.y; n.actor.set({ seated: sits ? 'chair' : null, weapon: null, ground: () => c.y }); });
    M.outside.forEach((c, i) => { const n = this.add(c.job === 'talker' ? 'towns' : role(i + 1), c.x, c.z, c.rot, { exact: true, stay: true }); n.life = n.market = true; n.job = c.job; n.face = c.rot; n.lift = 0.13; const q = { x: c.x, y: n.pos.y, z: c.z }; if (c.job !== 'diner' && this.G.ctx.colliders.resolve(q, 0.36, n.pos.y + 0.45, 1.2)) { n.pos.x = q.x; n.pos.z = q.z; n.anchor = { ...n.anchor, x: q.x, z: q.z }; } });
    M.rounds.forEach((r, k) => { for (let i = 0; i < 7; i++) { const at = (i / 7 + k * 0.07) * r.total, q = spot(r, at), n = this.add(role(i + k), q.x, q.z, 0, { exact: true }); Object.assign(n, { life: true, market: true, job: 'shopper', loop: r, s: at, lat: 0, dir: i % 2 ? -1 : 1, pace: 0.95 + (i * 3 + k) % 5 * 0.08, rest: 6 + Math.random() * 25, lift: 0.13 }); n.heading = n.wantH = q.h + (n.dir < 0 ? Math.PI : 0); n.root.rotation.y = n.heading; } });
    for (const n of this.list) if (n.lift) { n.pos.y += n.lift; n.actor.set({ ground: (x, z) => this.G.ground.heightAt(x, z) + n.lift }); }
  }
  // Work and shopping in place: keepers go between counter and shelves, everybody looks up when the officer comes near.
  trade(n, dt) {
    const p = this.G.player.where, d = dist(n.pos, p); if (n.seated === 'stand' && n.spots) {
      n.idle -= dt; if (!n.spot) n.spot = n.spots[0]; if (n.idle < 0) { n.spot = d < 7 ? n.spots[0] : n.spots[Math.random() * n.spots.length | 0]; n.idle = 4 + Math.random() * 7; }
      const left = dist(n.pos, n.spot), go = left > 0.06; if (go) { const a = headingTo(n.pos, n.spot), v = Math.min(0.7, left * 2.5); n.heading = dampAngle(n.heading, a, 7, dt); n.pos.x += Math.sin(a) * v * dt; n.pos.z += Math.cos(a) * v * dt; n.speed = damp(n.speed, v, 8, dt); } else { n.speed = damp(n.speed, 0, 9, dt); n.heading = dampAngle(n.heading, n.spot.rot, 5, dt); } n.act = go ? null : n.spot.act;
      if (d < 4.5 && this.G.time - (n.called ?? -99) > 45 && !this.G.player.vehicle && Math.abs(wrap(headingTo(n.pos, p) - n.heading)) < 1) { n.called = this.G.time; this.say(n, 'sell'); }
    } else if (n.job === 'browser') { n.idle -= dt; if (n.idle < 0) { n.idle = 3 + Math.random() * 5; n.act = n.act ? null : 'pick'; n.turn = (Math.random() - 0.5) * 0.7; } n.heading = dampAngle(n.heading, n.face + (n.turn || 0), 3, dt); }
    n.pos.y = n.floor; n.root.rotation.y = n.heading; n.actor.set({ speed: n.speed, act: n.act || null, look: this.glance(n, d, p) });
  }
  // Which way the head turns: to the officer when close by, else slowly here and there.
  glance(n, d, p) { const a = wrap(headingTo(n.pos, p) - n.heading); return d < 5.5 && Math.abs(a) < 1.2 ? a : Math.sin(this.G.time * 0.37 + n.anchor.x) * 0.35; }
  // Standing at a counter or with friends.
  linger(n) {
    n.idle -= 0.15; if (n.idle < 0) { n.idle = 2.5 + Math.random() * 5; n.act = Math.random() < 0.55 ? (n.job === 'talker' ? 'talk' : 'pick') : null; n.wantH = n.face + (Math.random() - 0.5) * 0.35; }
    if (dist(n.pos, n.anchor) > 0.5 && !n.dest) { n.dest = { x: n.anchor.x, z: n.anchor.z }; n.want = 1.1; }
  }
  // A shopper on the pavement stops now and then to look at what a shop has. True while standing.
  browse(n) {
    n.rest -= 0.15; if (n.rest > 0) return false; if (!n.browsing) { const q = spot(n.loop, n.s), c = n.loop.mid ??= { x: n.loop.reduce((a, p) => a + p.x, 0) / n.loop.length, z: n.loop.reduce((a, p) => a + p.z, 0) / n.loop.length }, side = Math.cos(q.h) * (c.x - q.x) - Math.sin(q.h) * (c.z - q.z) > 0 ? 1 : -1; n.browsing = true; n.face = q.h + side * Math.PI / 2; n.act = Math.random() < 0.6 ? 'pick' : null; }
    if (n.rest < -5 - n.nerve * 5) { n.browsing = false; n.act = null; n.rest = 14 + Math.random() * 30; return false; } n.dest = null; n.want = 0; n.wantH = n.face; return true;
  }
  // How far to the left (+) or right to keep of the usual line to pass whoever is ahead, and whether to wait.
  pass(n, h, reach) {
    const G = this.G, fx = Math.sin(h), fz = Math.cos(h); let best = reach, shift = 0, wait = false, flow = 0, other = 0;
    const see = (x, z, r, along = 0) => { const dx = x - n.pos.x, dz = z - n.pos.z, f = dx * fx + dz * fz, l = dx * fz - dz * fx; if (f < 0 || f > best || Math.abs(l) > r + .55) return; best = f; shift = (l > 0 ? -1 : 1) * (r + .75 - Math.abs(l)); other = (l > 0 ? 1 : -1) * (r + .75 + Math.abs(l)); wait = f < r + (n.motor ? 1.4 + n.speed * .35 : n.cycle ? 1.1 : .5) && Math.abs(l) < r + .25; flow = along; };
    if (!G.player.vehicle) see(G.player.pos.x, G.player.pos.z, .4); for (const v of G.vehicles.list) if (Math.abs(v.body.speed) < 1 && dist(v.body.pos, n.pos) < reach + 4) for (const c of v.body.circles()) see(c.x, c.z, c.r); for (const o of this.list) if (o !== n && !o.seated && !o.down && dist(o.pos, n.pos) < reach) see(o.pos.x, o.pos.z, o.cycle ? .5 : .3, (o.speed || 0) * Math.cos(o.heading - h));
    return { shift, other, wait, flow };
  }
  // The point a person on a round is heading for. It only ever moves on, staying `ahead` metres in front, so a sharp corner cannot trap anyone.
  round(n, dt, ahead) {
    const r = n.loop; let q, h, x, z; const put = () => { q = spot(r, n.s); h = q.h + (n.dir < 0 ? Math.PI : 0); x = q.x + Math.cos(h) * n.lat; z = q.z - Math.sin(h) * n.lat; };
    put(); const p = this.pass(n, h, n.motor ? 8 + n.speed : n.cycle ? 7 : 3.5), edge = q.w - .35, side = (n.cycle ? (q.w > 3.2 ? 1.6 : .9) : q.w - .75) * (this.G.time < (n.dodge || 0) ? -.3 : 1); let to = side + p.shift; if (p.shift && !n.market) { to = n.lat + p.shift; if (Math.abs(to) > edge && Math.abs(n.lat + p.other) < edge) to = n.lat + p.other; } // no room on the outside: pass on the open side of the road
    const aside = n.cycle && this.waiting(n); n.lat = aside ? damp(n.lat, n.aside.lat, 3.2, dt) : damp(n.lat, clamp(to, -edge, edge), 2.2, dt); n.wait = p.wait; n.flow = Math.max(0, p.flow); put();
    for (let k = 0; k < 40 && Math.hypot(x - n.pos.x, z - n.pos.z) < ahead; k++) { n.s += .3 * n.dir; n.laps = (n.laps || 0) + .3 / r.total; put(); }
    n.s = ((n.s % r.total) + r.total) % r.total; return { x, z };
  }
  // The horn: everyone in the way of the vehicle, or just beside it, steps to the edge of the road and waits there until it has gone by.
  honk(v) {
    const G = this.G; if (G.time < (this.honked ?? -1) + .2) return; this.honked = G.time; const b = v.body, back = b.speed < -.5 ? -1 : 1, fx = Math.sin(b.heading) * back, fz = Math.cos(b.heading) * back, half = b.spec.halfWidth;
    for (const n of this.list) {
      if (n.hostile || n.down || n.seated || n.talking || n.floor !== undefined || n.scare || Math.abs(n.pos.y - b.pos.y) > 3) continue; const dx = n.pos.x - b.pos.x, dz = n.pos.z - b.pos.z, f = dx * fx + dz * fz, l = dx * fz - dz * fx; if (f < -1 || f > 34 || Math.abs(l) > half + 2.2 + f * .12) continue;
      if (n.aside) { n.aside.end = G.time + 2; continue; }
      let side = Math.sign(l) || 1, at; if (n.loop) { // off to the nearer edge of the street
        const q = spot(n.loop, n.s), h = q.h + (n.dir < 0 ? Math.PI : 0), rx = Math.cos(h), rz = -Math.sin(h); if (Math.abs(l) < .5) side = Math.sign((n.lat || 1) * (rx * fz - rz * fx)) || side; const s = Math.sign((rx * fz - rz * fx) * side) || 1, lat = s * (q.w + (n.cycle ? -.45 : .45)); at = { lat, x: n.pos.x + rx * (lat - n.lat) + fx * .4, z: n.pos.z + rz * (lat - n.lat) + fz * .4 };
      } else { const go = half + 2.4 - Math.abs(l); if (go <= 0) continue; at = { x: n.pos.x + fz * side * go, z: n.pos.z - fx * side * go }; }
      if (!n.cycle) { const p = { x: at.x, y: n.pos.y, z: at.z }; G.ctx.colliders.resolve(p, .4, n.pos.y + .45, 1.2); at.x = p.x; at.z = p.z; } n.aside = { ...at, v, end: G.time + 2, last: G.time + 9 }; n.dest = n.path = null; n.moved = (n.moved || 0) + 1;
    }
  }
  // True while somebody keeps out of the way; ends once the vehicle has passed, stopped for long or turned off.
  waiting(n) {
    const a = n.aside, G = this.G; if (!a) return false; const b = a.v.body, dx = n.pos.x - b.pos.x, dz = n.pos.z - b.pos.z, f = (dx * b.vel.x + dz * b.vel.z), near = Math.hypot(dx, dz) < 18 && f > 0 && Math.hypot(b.vel.x, b.vel.z) > 1; if (G.time > (near ? a.last : a.end)) { if (n.loop) n.lat = clamp(a.lat, .35 - spot(n.loop, n.s).w, spot(n.loop, n.s).w - .35); n.aside = n.dest = n.path = null; return false; } return true;
  }
  ride(n, dt) {
    const G = this.G, saddle = n.saddle, at = this.round(n, dt, 2.8 + (n.motor ? n.speed * .45 : 0)), turn = clamp(wrap(headingTo(n.pos, at) - n.heading) * 2.6, -1.7, 1.7), hurry = this.shaken(n, dt);
    n.speed = damp(n.speed, n.wait ? Math.min(n.flow, n.pace) : n.pace * (n.aside ? .6 : 1) * hurry / (1 + Math.abs(turn) * (n.motor ? 2.2 : .7)), n.wait ? 5 : n.motor && Math.abs(turn) > .5 ? 3 : 1.6, dt); n.held = n.wait && n.speed < .3 ? (n.held || 0) + dt : 0; if (n.held > 4) { n.speed = 1; n.held = 0; n.dodge = G.time + 4; } // whoever is in the way is not moving: go round on the other side
    n.yaw = damp(n.yaw || 0, turn * Math.min(1, n.speed / 1.2) + (n.wobble || 0), 7, dt); n.heading = wrap(n.heading + n.yaw * dt); const ox = n.pos.x, oz = n.pos.z; n.pos.x += Math.sin(n.heading) * n.speed * dt; n.pos.z += Math.cos(n.heading) * n.speed * dt; n.pos.y -= saddle; G.ctx.colliders.resolve(n.pos, .35, n.pos.y + .45, 1.2); G.vehicles.blockWalker(n.pos, .35); G.ctx.colliders.resolve(n.pos, .35, n.pos.y + .45, 1.2); n.pos.y = damp(n.pos.y, G.ground.heightAt(n.pos.x, n.pos.z, n.pos.y + .4), 14, dt) + saddle;
    const d = Math.hypot(n.pos.x - ox, n.pos.z - oz); if (d < n.speed * dt * .4) { n.speed = Math.min(n.speed, 1.2); n.jam = (n.jam || 0) + dt; if (n.jam > .6) { n.jam = 0; n.dodge = G.time + 4; } } else n.jam = 0; n.rolled += d; // against something solid: round it on the other side
    n.crank = (n.crank + d * 1.35) % (Math.PI * 2); n.steer = damp(n.steer, clamp(Math.atan((n.motor ? SCOOT_BASE : BASE) * n.yaw / Math.max(n.speed, 1)), -.6, .6), 9, dt); n.root.rotation.set(0, n.heading, -Math.atan(n.speed * n.yaw / GRAV)); n.cycle.update(n.rolled, n.steer, n.crank); n.actor.set({ crank: n.crank, steer: n.steer });
  }
  // Village people far from the camera are hidden, and pose less often in the middle distance.
  show(n, dt) {
    const c = this.G.ctx.camera.position, d = Math.hypot(c.x - n.pos.x, c.y - n.pos.y, c.z - n.pos.z); n.root.visible = d < (n.floor !== undefined ? 52 : n.market ? 120 : 130); if (!n.root.visible || !this.G.visual) { if (!this.G.visual) n.actor.update(0); return; }
    const cast = d < 42; if (n.casts !== cast) { n.casts = cast; n.shadows ??= []; if (!n.shadows.length) n.root.traverse(o => { if (o.isMesh && o.castShadow) n.shadows.push(o); }); for (const o of n.shadows) o.castShadow = cast; }
    n.wait_ = (n.wait_ || 0) + dt; n.tick = (n.tick || 0) + 1; if (d > (n.market ? 26 : 60) && n.tick % (d > (n.market ? 60 : 120) ? 4 : 2)) return; n.actor.update(n.wait_); n.wait_ = 0;
  }
  next(role) { const c = CAST[role] || [1], i = this.cast[role] = (this.cast[role] ?? -1) + 1; return c[i % c.length]; }
  remove(n) { n.actor.dispose(); n.actor.root.removeFromParent(); this.list = this.list.filter(o => o !== n); }
  clear() { this.cast = {}; for (const n of [...this.list]) this.remove(n); }
  hostiles(group) { return this.list.filter(n => n.hostile && !n.down && !n.surrendered && (!group || n.group === group)); }
  say(n, kind) { if (this.G.time - (this.lastBark || -9) < 2.6 || dist(n.pos, this.G.player.where) > 55) return; this.lastBark = this.G.time; const text = pick(BARKS[kind], Math.random()); this.G.hud.bark(n, text); this.G.voices.cry(n, text); }
  alert(n, at, how = 'spot') { // wake this one and anyone close enough to hear him
    for (const o of this.list) if (o.hostile && !o.down && !o.surrendered && (o === n || (o.group === n.group && dist(o.pos, n.pos) < 42))) { if (o.state !== 'fight') { o.state = 'fight'; o.t = 0; o.cool = 0.7 + Math.random() * 1.2; o.dest = o.cover = null; } o.last = { x: at.x, z: at.z }; o.lost = 0; o.aware = 1; }
    if (how) this.say(n, how); this.G.emit('alerted', { n });
  }
  // How visible the player is to this person right now, 0 when hidden.
  sees(n) {
    const { player: p, ctx } = this.G; if (p.dead) return 0; const w = p.where, d = dist(n.pos, w), night = ctx.sun.night; let range = (52 - 26 * night) * n.sight; const lit = p.vehicle ? p.vehicle.lights : p.light; if (lit) range *= 1.6; if (p.crouch && !p.vehicle) range *= n.state === 'fight' ? 0.85 : 0.5; if (p.vehicle) range *= 1.5; if (n.state === 'fight') range *= 1.6;
    if (d > range || (p.hidden && d > (n.state === 'fight' ? 5 : 2.6))) return 0; const a = Math.abs(wrap(headingTo(n.pos, w) - n.heading)); if (n.state !== 'fight' && a > 1.05 && d > 2.6) return 0;
    eye.set(n.pos.x, n.pos.y + (n.crouch ? 1.05 : 1.6), n.pos.z); if (!this.G.ground.clear(eye, p.chest(chest))) return 0; return clamp(1.25 - d / range, 0.12, 1);
  }
  update(dt) {
    this.tokens = 0; for (const n of this.list) if (n.firing > 0) this.tokens++; this.bumps();
    for (const n of this.list) { if (n.life && (n.seated || n.cycle)) { if (n.cycle) this.ride(n, dt); else if (n.floor !== undefined && (n.root.visible || !n.spot)) this.trade(n, dt); this.show(n, dt); continue; } if (n.seated) { n.actor.update(this.G.visual ? dt : 0); continue; } this.one(n, dt); }
  }
  one(n, dt) {
    const G = this.G; n.t += dt; n.bark -= dt; n.firing = Math.max(0, (n.firing || 0) - dt);
    if (n.fling) { n.pos.x += n.vx * dt; n.pos.z += n.vz * dt; n.vx *= Math.exp(-3 * dt); n.vz *= Math.exp(-3 * dt); G.ctx.colliders.resolve(n.pos, 0.35, n.pos.y + 0.4, 1); n.fling -= dt; if (n.fling <= 0) { n.fling = 0; } }
    if (n.down || n.surrendered) { n.speed = 0; this.ground(n, dt); n.actor.update(G.visual ? dt : 0); return; }
    n.think -= dt; if (n.think <= 0) { n.think = 0.12 + Math.random() * 0.06; if (n.hostile) this.brain(n, 0.15); else this.civil(n, 0.15); }
    this.walk(n, dt); if (n.hostile) this.shoot(n, dt);
    n.actor.set({ speed: n.speed, aim: n.aim, aimPitch: n.pitch || 0, crouch: n.crouch, cheer: n.cheer }); if (n.market) n.actor.set({ act: n.speed < 0.3 && !n.scare ? n.act || null : null, look: this.glance(n, dist(n.pos, G.player.where), G.player.where) }); if (n.life) this.show(n, dt); else n.actor.update(G.visual ? dt : 0);
  }
  civil(n) {
    const p = this.G.player, w = p.where, d = dist(n.pos, w); if (n.talking) { n.want = 0; n.wantH = headingTo(n.pos, w); return; }
    if (n.scare && this.panic(n)) return;
    if (this.waiting(n)) { const a = n.aside; if (!a.there && dist(n.pos, a) > .35) { n.dest = a; n.want = 2.9; } else { a.there = true; n.dest = null; n.want = 0; n.wantH = headingTo(n.pos, a.v.body.pos); } return; }
    if (n.job === 'shopper' && this.browse(n)) return;
    if (n.loop) { n.dest = this.round(n, 0.15, n.pace > 2 ? 2.6 : 1.8); n.want = n.wait && (n.held = (n.held || 0) + 0.15) < 3 ? Math.min(n.flow || 0, n.pace) : n.pace; if (!n.wait) n.held = 0; return; }
    if (n.dest) { if (dist(n.pos, n.dest) < (n.job && n.stay ? 0.35 : 1)) { n.dest = null; n.want = 0; n.idle = 3 + Math.random() * 8; } return; }
    n.want = 0; if (n.job && !n.loop) this.linger(n); if (n.stay) return; n.idle -= 0.15; if (n.idle < 0) { const a = Math.random() * 6.28, r = Math.random() * n.anchor.r; n.dest = { x: n.anchor.x + Math.cos(a) * r, z: n.anchor.z + Math.sin(a) * r }; n.want = 1.2; n.idle = 9; }
  }
  brain(n, dt) {
    const G = this.G, p = G.player, seen = this.sees(n), w = p.where, d = dist(n.pos, w); n.seen = seen;
    if (n.state === 'flee') { if (!n.dest || dist(n.pos, n.dest) < 3) { if (n.dest) n.escaped = true; const a = headingTo(w, n.pos); n.dest = { x: n.pos.x + Math.sin(a) * 60, z: n.pos.z + Math.cos(a) * 60 }; } n.want = 5.6; n.aim = n.crouch = false; return; }
    if (n.state !== 'fight') {
      // Awareness builds from sight and sound.
      let up = seen * (n.state === 'suspect' ? 2.3 : 1.5) * (d < 9 ? 2.2 : 1), src = seen ? w : null;
      for (const s of G.noises) { if (s.by || s.heard === n) continue; const k = 1 - Math.hypot(s.x - n.pos.x, s.z - n.pos.z) / s.r; if (k <= 0) continue; if (s.kind === 'shot') { this.alert(n, s); return; } up += k * (s.kind === 'step' ? 1.1 : s.kind === 'engine' ? 0.9 : 1.4); src ??= s; }
      n.aware = clamp(n.aware + (up > 0 ? up * dt : -0.12 * dt), 0, 1); if (src) n.last = { x: src.x, z: src.z };
      if (n.aware >= 1 && seen) return this.alert(n, w); if (n.aware >= 1) n.aware = 0.85;
      if (n.aware > 0.42 && n.state !== 'suspect') { n.state = 'suspect'; n.t = 0; n.dest = null; this.say(n, 'suspect'); }
      if (n.state === 'suspect') { n.aim = n.aware > 0.65; if (n.last) n.wantH = headingTo(n.pos, n.last); if (n.t > 1.6 && n.last && !n.stay) { n.dest = n.last; n.want = dist(n.pos, n.last) > (n.movedAt ? LOOK : 2.5) ? 1.7 : 0; } if (n.aware < 0.12) { n.state = 'patrol'; n.aim = false; n.dest = null; this.say(n, 'calm'); } return; }
      n.aim = n.crouch = false;
      if (n.target) return this.hunt(n); // finale: heading for the great tusker
      if (n.dest) { if (dist(n.pos, n.dest) < 1.2) { n.dest = null; n.want = 0; n.idle = 2 + Math.random() * 7; n.wantH = n.heading + (Math.random() - 0.5) * 2.5; } return; }
      n.want = 0; n.idle -= dt; if (n.idle < 0 && !n.stay) { const a = Math.random() * 6.28, r = Math.random() * n.anchor.r; n.dest = { x: n.anchor.x + Math.cos(a) * r, z: n.anchor.z + Math.sin(a) * r }; n.want = 1.25; } else if (n.idle < 0) { n.wantH = n.heading + (Math.random() - 0.5) * 1.6; n.idle = 3 + Math.random() * 4; } return;
    }
    // Fighting.
    if (seen) { n.last = { x: w.x, z: w.z }; n.lost = 0; n.search = false; } else n.lost += dt;
    // A shot gives away roughly where it came from.
    if (!seen && n.lost > 0.6) for (const s of G.noises) if (s.kind === 'shot' && !s.by && Math.hypot(s.x - n.pos.x, s.z - n.pos.z) < s.r) { const e = Math.min(6, Math.hypot(s.x - n.pos.x, s.z - n.pos.z) * 0.12); n.last = { x: s.x + (Math.random() - 0.5) * e, z: s.z + (Math.random() - 0.5) * e }; n.lost = 0.6; }
    if (n.target && n.nerve > 0.45 && d > 24) return this.hunt(n);
    // Out of sight for a while: one of them walks up to look, but keeps a few metres off, while the others watch from where they are.
    if (n.lost > 8 && !n.stay && !n.target && n.last && (n.search || !this.list.some(o => o !== n && o.search && o.group === n.group && !o.down))) {
      n.search = true; n.crouch = false; n.aim = true; const near = dist(n.pos, n.last) < LOOK + 1; n.wantH = headingTo(n.pos, n.last); if (near) { n.dest = null; n.want = 0; } else if (!n.dest?.look) { const a = headingTo(n.last, n.pos); n.dest = { ...G.ground.free(n.last.x + Math.sin(a) * LOOK, n.last.z + Math.cos(a) * LOOK, 0.4), look: true }; } if (n.dest) n.want = 1.6; if (n.lost < 45) return;
      n.search = false; n.dest = null; n.state = 'suspect'; n.aware = 0.6; n.t = 0; n.aim = false; this.say(n, 'lost'); return;
    }
    if (n.last) n.wantH = headingTo(n.pos, n.last);
    if (n.dest && d < KEEP - 4 && n.vx * (w.x - n.pos.x) + n.vz * (w.z - n.pos.z) > 0.3 * d) { n.dest = n.path = null; n.want = 0; n.cover = { x: n.pos.x, z: n.pos.z }; n.movedAt = G.time; } // his way round leads to the officer: stop here
    // They hold their place and shoot from it. Somebody only moves to find his first cover, when the officer comes too close, or once in a long while; never more than two at a time.
    n.replan = (n.replan ?? 0) - dt; const close = seen && d < KEEP - 4 && G.time - (n.movedAt ?? -99) > 4;
    if (!n.dest && !n.stay && (close || !n.cover || n.replan <= 0)) {
      if (this.list.filter(o => o !== n && o.group === n.group && o.dest && o.state === 'fight' && !o.down).length >= 2 && !close) n.replan = 1 + Math.random() * 2;
      else {
        n.replan = 22 + Math.random() * 18; const mates = this.hostiles(n.group), flank = close || n.flanked || !n.cover || n.nerve < 0.4 || mates.filter(o => o.flanked).length >= Math.ceil(mates.length / 3) ? 0 : mates.some(o => o.flanked < 0) ? 1 : -1, c = this.findCover(n, flank); n.flanked ||= flank; if (flank) this.say(n, 'flank');
        const a = headingTo(w, n.pos), spot = c || (d < KEEP ? G.ground.free(n.pos.x + Math.sin(a) * (KEEP + 3 - d), n.pos.z + Math.cos(a) * (KEEP + 3 - d), 0.4) : null); n.cover = spot || { x: n.pos.x, z: n.pos.z }; if (spot) { n.dest = { x: spot.x, z: spot.z }; n.want = close ? 3.4 : 2.7; n.movedAt = G.time; }
      }
    }
    if (n.dest) { n.crouch = false; if (dist(n.pos, n.dest) < 0.9) { n.dest = null; n.want = 0; n.movedAt = G.time; } } else n.want = 0;
    // Stand to shoot, duck in between.
    if (!n.dest) { const hide = n.cool > 0.5 && n.burst <= 0; n.crouch = hide; } n.aim = !n.crouch && n.lost < 5;
  }
  hunt(n) { // walk towards the elephant and line up a shot
    const e = n.target; if (e.dead) { n.target = null; return; } const d = dist(n.pos, e.pos); n.crouch = false;
    eye.set(n.pos.x, n.pos.y + 1.5, n.pos.z); chest.set(e.pos.x, e.pos.y + e.h * 0.6, e.pos.z);
    if (d < 44 && this.G.ground.clear(eye, chest)) { n.want = 0; n.dest = null; n.wantH = headingTo(n.pos, e.pos); n.aim = true; n.aiming = (n.aiming || 0) + 0.15; n.shootAt = e; } else { n.aim = false; n.aiming = 0; n.shootAt = null; n.dest = { x: e.pos.x, z: e.pos.z }; n.want = 2.7; }
  }
  findCover(n, flank) {
    const from = n.last || this.G.player.where; let best = null, bs = -1e9; const mine = headingTo(from, n.pos);
    this.G.ctx.colliders.query(n.pos.x, n.pos.z, flank ? 26 : 20, c => {
      if ((c.r ?? 1) < 0.24 || c.y1 - n.pos.y < 0.8) return; const a = Math.atan2(c.x - from.x, c.z - from.z), size = c.box ? Math.min(Math.hypot(c.hx, c.hz), 5) : c.r, x = c.x + Math.sin(a) * (size + 0.55), z = c.z + Math.cos(a) * (size + 0.55), away = Math.hypot(x - from.x, z - from.z), go = Math.hypot(x - n.pos.x, z - n.pos.z);
      { const k = Math.max(0, Math.min(1, ((from.x - n.pos.x) * (x - n.pos.x) + (from.z - n.pos.z) * (z - n.pos.z)) / (go * go || 1))), pass = Math.hypot(n.pos.x + (x - n.pos.x) * k - from.x, n.pos.z + (z - n.pos.z) * k - from.z); if (pass < Math.min(KEEP - 3, dist(n.pos, from) - 0.5)) return; } // the way there must not lead past the officer
      if (away < KEEP || go > (flank ? 30 : 26)) return; let s = -go * 0.6 - Math.abs(away - 25) * 0.6 + Math.random() * 5 + (c.box ? 2 : 0); if (go < 2.5) s -= 7; if (flank) s += 14 - Math.abs(wrap(a - mine) - flank * 1.25) * 12; for (const o of this.list) if (o !== n && o.cover && Math.hypot(o.cover.x - x, o.cover.z - z) < 2.5) s -= 9;
      if (s > bs && this.G.ground.depthAt(x, z) < 0.3) { bs = s; best = { x, z }; }
    });
    if (best) return this.G.ground.free(best.x, best.z, 0.4); if (flank) { const a = mine + flank * 0.8; return this.G.ground.free(from.x + Math.sin(a) * 25, from.z + Math.cos(a) * 25, 0.4); } return null;
  }
  walk(n, dt) {
    const G = this.G; let mx = 0, mz = 0; const want = n.dest ? n.want : 0;
    if (n.dest) {
      // No headway for a while, even if moving: work out a real way round.
      const left = dist(n.pos, n.dest); if (n.goal !== n.dest || left < n.bestLeft - 0.6) { n.goal = n.dest; n.bestLeft = left; n.noGain = 0; } else if ((n.noGain += dt) > 1.3 && !n.path && left > 1.5) { n.noGain = 0; n.path = findPath(G, n.pos, n.dest); n.pathTo = n.dest; }
      if (n.path && (n.pathTo !== n.dest || !n.path.length)) n.path = null; if (n.path) while (n.path.length && dist(n.pos, n.path[0]) < 0.75) n.path.shift();
      let a = headingTo(n.pos, n.path?.[0] || n.dest); n.probe = (n.probe || 0) - dt; if (n.probe <= 0) { n.probe = 0.2; n.bend = 0; for (const o of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) { let bad = false; for (const L of [1.1, 2.4]) { const x = n.pos.x + Math.sin(a + o) * L, z = n.pos.z + Math.cos(a + o) * L; G.ctx.colliders.query(x, z, 0.4, c => { if (bad || c.y1 < n.pos.y + 0.4 || c.y0 > n.pos.y + 1.6) return; bad = c.box ? Math.abs((x - c.x) * c.c - (z - c.z) * c.sn) < c.hx + 0.35 && Math.abs((x - c.x) * c.sn + (z - c.z) * c.c) < c.hz + 0.35 : Math.hypot(x - c.x, z - c.z) < c.r + 0.35; }); } if (!bad) { n.bend = o; break; } } if (n.side === undefined || !n.bend) n.side = Math.sign(n.bend); else if (n.bend && n.side) n.bend = Math.abs(n.bend) * n.side; }
      a += n.bend || 0; mx = Math.sin(a) * want; mz = Math.cos(a) * want; if (n.state !== 'fight' || want > 3) n.wantH = a;
    }
    n.vx = n.fling ? n.vx : damp(n.vx, mx, 7, dt); n.vz = n.fling ? n.vz : damp(n.vz, mz, 7, dt);
    if (!n.fling) { const ox = n.pos.x, oz = n.pos.z; n.pos.x += n.vx * dt; n.pos.z += n.vz * dt; G.ctx.colliders.resolve(n.pos, 0.34, n.pos.y + 0.45, 1.2); if (G.vehicles.blockWalker(n.pos, 0.34) || !n.hostile) G.ctx.colliders.resolve(n.pos, 0.34, n.pos.y + 0.45, 1.2); for (const o of this.list) if (o !== n && !o.down && !o.seated) { const dx = n.pos.x - o.pos.x, dz = n.pos.z - o.pos.z, d = Math.hypot(dx, dz); if (d < 0.7 && d > 0.01) { n.pos.x += dx / d * (0.7 - d) * 0.5; n.pos.z += dz / d * (0.7 - d) * 0.5; } } n.speed = damp(n.speed, Math.hypot(n.pos.x - ox, n.pos.z - oz) / Math.max(dt, 1e-3), 12, dt); if (n.dest && n.speed < want * 0.2) { n.stuck += dt; if (n.stuck > 2.2) { n.stuck = 0; n.path = null; n.dest = null; n.replan = 0; n.side = undefined; n.pathTo = null; } } else n.stuck = 0; }
    n.heading = dampAngle(n.heading, n.wantH, n.state === 'fight' ? 9 : 5, dt); this.ground(n, dt);
  }
  // Height of the paving under somebody in the market; worked out again only after a few steps.
  kerb(n) { if (!n.kerb || dist(n.kerb, n.pos) > 0.25) { const { x, z } = n.pos, d = Math.min(townDist(x, z), Math.abs(z - TOWN.cz) - TOWN.w / 2), corner = TOWN.streetsX.some(q => Math.abs(q - x) < 14) && TOWN.streetsZ.some(q => Math.abs(q - z) < 14); n.kerb = { x, z }; n.lift = d > -0.05 && d < TOWN.walk + (corner ? 1.1 : 0.1) ? 0.13 : 0.03; // the pavement is wider round a corner
    } return n.lift; }
  ground(n, dt) { const y = Math.max(this.G.ground.heightAt(n.pos.x, n.pos.z, n.pos.y + 0.4), -1.3) + (n.lift === undefined ? 0 : this.kerb(n)); if (n.vy > 0 || n.pos.y > y + 0.35) { n.vy -= GRAV * dt; n.pos.y = Math.max(y, n.pos.y + n.vy * dt); if (n.pos.y === y) n.vy = 0; } else { n.pos.y = damp(n.pos.y, y, 18, dt); n.vy = 0; } n.actor.root.rotation.y = n.heading; }
  shoot(n, dt) {
    const G = this.G; n.cool -= dt; if (n.shootAt && n.target && !n.target.dead && n.aim) { if (n.aiming > 2.6 && n.cool <= 0) { n.cool = 2.8 + Math.random() * 1.6; this.fireAt(n, n.shootAt.pos, n.shootAt.h * 0.6, 0.02); } if (n.state !== 'fight') return; }
    if (n.state !== 'fight' || !n.aim || G.player.dead || G.cut.active) return; const p = G.player, w = p.where, d = dist(n.pos, w); if (Math.abs(wrap(headingTo(n.pos, w) - n.heading)) > 0.35) return;
    if (n.cool <= 0 && n.burst <= 0) { if (!n.seen || this.tokens >= (this.hostiles(n.group).length > 4 ? 3 : 2) || this.blocked(n, w, d)) { n.cool = 0.25; return; } n.burst = n.boss ? 4 : 1 + (Math.random() * 3 | 0); n.cool = 0; }
    if (n.burst > 0 && n.cool <= 0) {
      n.burst--; n.firing = 0.8; n.cool = n.burst > 0 ? 0.34 : 1.1 + Math.random() * 1.4; // fair: harder to hit when far, moving or crouched
      const move = p.vehicle ? Math.min(1, Math.abs(p.vehicle.body.speed) / 14) : Math.min(1, p.speed / 6.4), s = (0.016 + move * 0.045 + (p.crouch ? 0.012 : 0) + Math.min(0.03, d * 0.0005) + (n.t < 2.5 ? 0.03 : 0)) / n.skill; this.fireAt(n, w, p.vehicle ? 1.1 : p.crouch ? 0.75 : 1.2, s);
    }
  }
  // A friend stands in the line of fire.
  blocked(n, w, d) { const fx = Math.sin(n.heading), fz = Math.cos(n.heading); return this.list.some(o => { if (o === n || o.down || o.seated) return false; const dx = o.pos.x - n.pos.x, dz = o.pos.z - n.pos.z, f = dx * fx + dz * fz; return f > 0.5 && f < d && Math.abs(dx * fz - dz * fx) < 0.6; }); }
  fireAt(n, at, h, spread) {
    const G = this.G; eye.set(n.pos.x + Math.sin(n.heading) * 0.5, n.pos.y + 1.42, n.pos.z + Math.cos(n.heading) * 0.5); DIR.set(at.x - eye.x, at.y + h - eye.y, at.z - eye.z).normalize(); n.pitch = Math.asin(DIR.y); const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.3; DIR.x += g() * spread; DIR.y += g() * spread; DIR.z += g() * spread; DIR.normalize();
    n.actor.set({ fire: true }); G.combat.shot(eye, DIR, { by: n, damage: n.boss ? 13 : 9, elephant: 26, muzzle: n.actor.muzzle });
  }
  hurt(n, dmg, by, dir) {
    if (n.down || n.surrendered) return; if (!n.hostile) return this.frighten(n, dir?.x || 0, dir?.z || 0); n.health -= dmg; n.vx += (dir?.x || 0) * 1.6; n.vz += (dir?.z || 0) * 1.6; this.G.emit('poacherHit', { n });
    if (n.health <= 0) return this.takeDown(n, 'down'); if (n.state !== 'fight') this.alert(n, this.G.player.where);
    if (!n.boss && !n.fatal && !n.noGiveUp && n.health < 45 && Math.random() < 0.55) return this.surrender(n); n.burst = 0; n.cool = Math.max(n.cool, 1.2); if (!n.stay && !n.dest && this.G.time - (n.movedAt ?? -99) > 9 && Math.random() < 0.35) n.replan = 0; // hit: ducks, and now and then goes to other cover
  }
  surrender(n) { n.surrendered = true; n.aim = false; n.shootAt = null; this.release(n); n.actor.set({ speed: 0, aim: false, crouch: true, weapon: null, cheer: true }); this.say(n, 'give'); this.G.emit('surrender', { n }); }
  takeDown(n, how) { n.down = true; this.G.voices.silence(n); n.how = how; n.shootAt = null; this.release(n); n.actor.set({ speed: 0, aim: false, crouch: false, dead: true, cheer: false }); this.G.emit('poacherDown', { n, how }); const mate = this.hostiles(n.group).find(o => dist(o.pos, n.pos) < 30); if (mate && how === 'down') this.say(mate, 'down'); }
  arrest(n) { n.arrested = true; if (!n.surrendered) { n.surrendered = true; n.aim = false; n.shootAt = null; } n.actor.set({ speed: 0, aim: false, crouch: true, weapon: null, cheer: false }); this.G.emit('arrested', { n }); }
  release(n) { n.cover = null; n.dest = null; n.burst = 0; }
  canArrest() { // the closest poacher who has given up, or who can be surprised from behind
    const p = this.G.player; if (p.vehicle || p.dead) return null; let best = null, bd = 2.4; for (const n of this.list) { if (!n.hostile || n.down || n.arrested || n.seated) continue; const d = dist(n.pos, p.pos); if (d > bd) continue; const behind = Math.abs(wrap(headingTo(n.pos, p.pos) - n.heading)) > 1.5; if (n.surrendered || (n.state !== 'fight' && behind) || (n.boss && n.health < 60)) { bd = d; best = n; } } return best;
  }
  knock(n, x, z, dmg) { if (n.down) return; n.fling = 0.7; n.vx = x * 7; n.vz = z * 7; n.vy = 2.6; this.takeDown(n, 'knocked'); }
  hitByVehicle(v, sp) {
    const b = v.body; for (const n of this.list) { if (n.seated || n.down || n.boss && n.immune || Math.abs(n.pos.y - b.pos.y) > 2 || dist(n.pos, b.pos) > 4) continue; for (const c of b.circles()) { const dx = n.pos.x - c.x, dz = n.pos.z - c.z, d = Math.hypot(dx, dz) || 0.01; if (d > c.r + 0.4) continue; if (n.hostile && sp > 4) { if (n.surrendered) break; this.knock(n, b.vel.x / sp, b.vel.z / sp); this.G.audio.thud(n.pos); } else { n.pos.x += dx / d * (c.r + 0.45 - d); n.pos.z += dz / d * (c.r + 0.45 - d); if (!n.hostile) this.struck(n, b, dx / d, dz / d); } break; } }
  }
  // ---- Fright. Ordinary people mind their own business: only being touched by a vehicle, by the officer or by a bullet frightens them, and only the one who was hit.
  // A vehicle has run into `n`; nx, nz points from the vehicle to the person.
  struck(n, b, nx, nz) {
    this.G.ctx.colliders.resolve(n.pos, 0.36, n.pos.y + (n.cycle ? 0.45 - n.saddle : 0.45), 1.2); const push = b.vel.x * nx + b.vel.z * nz; if (push < 0.8) return; // he walked into its side
    const L = Math.hypot(b.vel.x, b.vel.z), fx = b.vel.x / L, fz = b.vel.z / L, side = Math.sign((n.pos.x - b.pos.x) * fz - (n.pos.z - b.pos.z) * fx) || 1; this.frighten(n, fz * side + fx * 0.35, -fx * side + fz * 0.35, Math.min(5.5, 3 + L * 0.2));
  }
  // The officer walking or running into somebody.
  bumps() {
    const p = this.G.player; if (p.vehicle || p.dead || p.swimming) return;
    for (const n of this.list) {
      if (n.hostile || n.down || n.seated) continue; const dx = n.pos.x - p.pos.x, dz = n.pos.z - p.pos.z, d = Math.hypot(dx, dz) || 0.01, r = n.cycle ? 0.72 : 0.6; if (d > r || Math.abs(n.pos.y - p.pos.y - (n.cycle ? n.saddle : 0)) > 1.5) continue;
      n.pos.x += dx / d * (r - d); n.pos.z += dz / d * (r - d); this.G.ctx.colliders.resolve(n.pos, 0.34, n.pos.y + (n.cycle ? 0.45 - n.saddle : 0.45), 1.2); if ((p.vel.x * dx + p.vel.z * dz) / d > 0.9) this.frighten(n, dx / d, dz / d, 2.2);
    }
  }
  // Jumps aside along x, z, calls out, then runs off for a few seconds. Nobody is hurt.
  frighten(n, x, z, jump = 2.5) {
    const now = this.G.time; if (n.scare && now < n.scare.t + 1) return; const L = Math.hypot(x, z) || 1; x /= L; z /= L;
    n.aside = null; n.scare = { t: now, end: now + 4 + Math.random() * 2, x, z }; n.scares = (n.scares || 0) + 1; this.say(n, 'hit'); if (n.cycle) return;
    n.vx = x * jump; n.vz = z * jump; n.vy = 1.5; n.pos.y += 0.02; n.fling = 0.32; if (n.stay || n.talk || n.talking) { n.scare.end = now; return; } // people the story needs only start back
    n.dest = n.path = null; n.scare.home = n.loop ? null : { x: n.anchor.x, z: n.anchor.z };
  }
  // Running from the fright, then walking back. False once it is over.
  panic(n) {
    const s = n.scare, G = this.G; if (n.fling) return true; if (G.time > s.end) { n.dest = n.path = null; n.scare = null; if (s.home) { n.dest = s.home; n.want = 1.25; } return false; }
    if (!n.dest || dist(n.pos, n.dest) < 1.2) { // the most open way, roughly away from whatever hit him
      let best = null, bs = -1e9; const a = Math.atan2(s.x, s.z); eye.set(n.pos.x, n.pos.y + 0.9, n.pos.z);
      for (const o of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4]) { DIR.set(Math.sin(a + o), 0, Math.cos(a + o)); const far = Math.min(16, G.ctx.colliders.raycast(eye, DIR, 17) - 1.2), x = n.pos.x + DIR.x * far, z = n.pos.z + DIR.z * far, q = far - Math.abs(o) * 2.5 - Math.abs(G.ground.heightAt(x, z, n.pos.y + 1) - n.pos.y) * 2 - G.ground.depthAt(x, z) * 30; if (q > bs) { bs = q; best = { x, z }; } }
      n.dest = best;
    }
    n.want = 4.4; return true;
  }
  // A cyclist who was hit wobbles, then rides off faster for a while. Returns how much faster.
  shaken(n) {
    const s = n.scare; n.wobble = 0; if (!s) return 1; const t = this.G.time - s.t; if (this.G.time > s.end + 2) { n.scare = null; return 1; }
    n.wobble = Math.sin(t * 9) * 1.5 * Math.max(0, 1 - t / 1.7); return t < 0.8 ? 0.8 : 1.75;
  }
}
BARKS.hit = ['Aiyo! Careful!', 'Watch where you are going!', 'Amme! You hit me!', 'Slow down, sir!'];
BARKS.sell = ['Come, sir, come!', 'Fresh stock today, sir!', 'What can I get you, sir?', 'Good price for you, sir!', 'Namaskaram, sir!'];
