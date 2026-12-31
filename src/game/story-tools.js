// Building blocks shared by the missions: framing, camps, drivers, chases and the herding stages.
import { PLACES as P, RIVER } from '../core/layout.js';
import { dist, headingTo } from './util.js';
import { findPath } from './pathing.js';
const F = RIVER.ford;
// World point `h` metres above the ground (or water).
export const pt = (M, x, z, h) => [x, Math.max(0, M.G.ground.heightAt(x, z)) + h, z];
export const at = (o, h) => { const p = o.pos || o; return [p.x, (p.y || 0) + h, p.z]; };
export const count = (h, fn) => h.list.filter(e => !e.dead && fn(e)).length;
// Over-the-shoulder framing of `who`, seen from beside `other`.
export function orbit(M, who, other, d, h) { const get = o => o.pos || o, place = k => () => { const a = get(who), b = get(other), g = headingTo(a, b) + 0.42 + k; return pt(M, a.x + Math.sin(g) * d, a.z + Math.cos(g) * d, h); }; return { from: place(0), to: place(0.13), look: () => at(who, 1.45) }; }

export function farm(M, dt) { // crops suffer while elephants stand in them
  if (M.i < 1 || M.i > 2) { M.gauge = null; return; } const n = count(M.herd, e => dist(e.pos, P.farms) < P.farms.r - 8); M.v.farm = Math.max(0, M.v.farm - n * dt * 0.00062); M.gauge = { label: 'Crops', v: M.v.farm };
  if (M.v.farm <= 0) M.fail('The farms are ruined'); else if (M.v.farm < 0.45 && !M.v.fw) { M.v.fw = true; M.say('Ammini', 'Half the field is gone! Officer, please!'); }
}
export function camp(M, group, spawns, n, skill = 1) { for (let i = 0; i < n; i++) { const s = spawns[i % spawns.length], k = i >= spawns.length ? 3 : 0; M.G.people.add('poacher', s.x + k, s.z + k, s.rot ?? 0, { group, roam: i % 3 === 0 ? 14 : 6, skill }); } }
export function spots(M, id) { const c = P[id]; return [[5, 3], [-6, -5], [3, -8]].map(([x, z]) => M.G.ground.free(c.x + x, c.z + z, 1)); }
export const clearGroup = (M, g) => { for (const n of [...M.G.people.list]) if (n.group === g) M.G.people.remove(n); };
export function arrestAll(M, g) { for (const n of M.G.people.hostiles(g)) { if (n.seated) bail(M, n); n.fatal ? M.G.people.takeDown(n, 'quiet') : M.G.people.arrest(n); } }

export function seat(M, v, path, ai, group, role = 'poacher') { const n = M.G.people.add(role, path[0].x + 3, path[0].z, 0, { group, noGiveUp: role === 'boss' }); n.seated = v; M.G.vehicles.assign(v, n.actor, path, ai); return n; }
// Someone climbs out of a vehicle and becomes an ordinary person again.
export function bail(M, n) {
  const v = n.seated; if (!v) return; const { G } = M, h = v.body.heading, p = G.ground.free(v.body.pos.x + Math.cos(h) * 1.9, v.body.pos.z - Math.sin(h) * 1.9, 0.4); n.seated = null; v.driver = null; if (v.ai) v.ai.stop = true;
  G.ctx.scene.add(n.root); n.root.rotation.set(0, h, 0); n.pos.set(p.x, G.ground.heightAt(p.x, p.z, v.root.position.y + 0.5), p.z); n.heading = n.wantH = h; n.anchor.x = p.x; n.anchor.z = p.z; n.actor.set({ seated: null, weapon: n.weapon, speed: 0 }); n.spotted = true;
}
export function backup(M) { // one more arrives by jeep from the depot road
  const G = M.G, path = G.nav.route({ x: 330, z: -335 }, P.campA), v = G.vehicles.add('jeep', path[0].x, path[0].z, headingTo(path[0], path[2]), { variant: 'poacher', owner: 'poacher', health: 80 }), a = seat(M, v, path, { top: 13 }, 'A'); M.v.total += 1; M.say('Raghavan', 'Engine on the depot road. More of them.');
  M.v.late = { v, out() { if (a.seated && !M.over) { bail(M, a); G.people.alert(a, G.player.where); } } }; M.after(18, M.v.late.out);
}
export function tailPath(M) { // the buyer's walk from the main street back to his godown, always leading away from Suku
  const G = M.G, b = G.spawns.buyer[0], far = b.x > P.town.x - 20 ? P.town.x - 120 : P.town.x - 10, r = G.nav.route(b, { x: far, z: P.town.z }), out = [{ x: b.x, z: b.z }];
  for (let i = 0; i < r.length; i += 2) { const q = r[i], h = headingTo(r[Math.max(0, i - 1)], r[Math.min(i + 1, r.length - 1)]), o = q.width / 2 + 0.9; out.push(G.ground.free(q.x - Math.cos(h) * o, q.z + Math.sin(h) * o, 0.5)); }
  const lead = findPath(G, out[0], out[1]); if (lead?.length) { const open = (a, b) => { const L = dist(a, b); for (let t = 0; t < L; t += 0.5) { const x = a.x + (b.x - a.x) * t / L, z = a.z + (b.z - a.z) * t / L; if (G.colliders.resolve({ x, z }, 0.45, G.ground.heightAt(x, z) + 0.3, 1.4)) return false; } return true; }, all = [out[0], ...lead], turns = []; for (let i = 0; i < all.length - 1;) { let j = all.length - 1; while (j > i + 1 && !open(all[i], all[j])) j--; const n = Math.ceil(dist(all[i], all[j]) / 9); for (let k = 1; k <= n; k++) turns.push({ x: all[i].x + (all[j].x - all[i].x) * k / n, z: all[i].z + (all[j].z - all[i].z) * k / n }); i = j; } out.splice(1, 0, ...turns.slice(0, -1)); } const s = M.v.suku?.pos || G.spawns.informant.at(-1), cut = out.findIndex(p => dist(p, s) < 25); return (cut > 3 ? out.slice(0, cut) : out).reverse();
}
export const chaseEvents = { vehicleDisabled(M, { v }) { if (v === M.v.car) { M.v.stopped = true; M.G.audio.crash(v.root.position, 0.8); } }, vehicleArrived(M, { v }) { if (v === M.v.car) M.v.arrived = true; } };
function behind(M, path, h, gap) { const G = M.G, x = path[0].x - Math.sin(h) * gap, z = path[0].z - Math.cos(h) * gap, n = G.nav.nearest(x, z), s = n.d < 14 ? n : { x, z }; M.jeep.body.place(s.x, s.z, h); G.vehicles.sync(M.jeep, 1); G.vehicles.enter(M.jeep); G.cam.snap(h); }
export function startChase(M, from, to, { gap = 38, health = 110, brave = 5.4, role = 'poacher' } = {}) { const G = M.G, path = G.nav.route(from, to), h = headingTo(path[0], path[2]), v = M.v.car = G.vehicles.add('jeep', path[0].x, path[0].z, h, { variant: 'poacher', owner: 'poacher', health }); M.v.driver = seat(M, v, path, { top: 21, brave }, 'X', role); behind(M, path, h, gap); }
export function bossChase(M) { startChase(M, { x: 20, z: -660 }, { x: -200, z: 128 }, { gap: 34, health: 190, brave: 5.6, role: 'boss' }); M.v.block = M.G.herd.spawn('block', -200, 104, ['cow', 'bull', 'calf', 'cow'], { passive: true, wander: 5, calm: 0.2 }); M.v.block.stay = { x: -200, z: 104, r: 9 }; }
export function wave(M, n, w) { const G = M.G, g = P.grove, s = G.spawns.grove; for (let i = 0; i < n; i++) { const q = s[(i * 3 + w * 2) % s.length], a = headingTo(g, q), r = 78 + (i % 3) * 9, o = G.people.add('poacher', g.x + Math.sin(a) * r, g.z + Math.cos(a) * r, a + Math.PI, { group: 'W', target: M.v.great, skill: 0.95 + w * 0.08, sight: 1.2 }); o.spotted = true; } }
// Return fire from the vehicle being chased: rate limited and inaccurate.
function shootFrom(M, dt, skill = 0.6) {
  const { G } = M, c = M.v.car, n = M.v.driver, p = G.player, w = c.root.position; M.v.gun = (M.v.gun ?? 4) - dt; const d = dist(w, p.where); if (M.v.gun > 0 || !n.seated || d > 48 || d < 9) return;
  M.v.burst = (M.v.burst || 3) - 1; M.v.gun = M.v.burst > 0 ? 0.35 : 3 + Math.random() * 2.5; const s = 0.05 / skill, O = G.v3(w.x, w.y + 1.7, w.z), V = p.chest(G.v3()).sub(O).normalize(); V.x += (Math.random() - 0.5) * s; V.y += (Math.random() - 0.5) * s; V.z += (Math.random() - 0.5) * s; V.normalize(); G.combat.shot(O.addScaledVector(V, 2.6), V, { by: c, damage: 7, elephant: 0 });
}
export function chaseTick(M, dt, lost, max = 240) {
  const { G } = M, c = M.v.car, d = dist(c.root.position, G.player.where), ai = c.ai; M.target = { x: c.root.position.x, z: c.root.position.z, r: 3, up: 2.6 }; M.gauge = { label: 'Their jeep', v: c.health / c.maxHealth };
  // The driver eases off when far ahead and pushes harder when pressed, within what the jeep can do.
  if (ai && !ai.rubber) ai.rubber = () => { const e = dist(c.root.position, G.player.where); return e > 130 ? 0.62 : e > 70 ? 0.8 : e < 16 ? 1.04 : 0.94; };
  shootFrom(M, dt); G.hud.sub(d > 110 ? 'You are falling behind' : ''); M.v.far = d > max ? (M.v.far || 0) + dt : 0; if (M.v.far > 4 || (M.v.arrived && M.cur.id === 'chase' && !M.v.stopped)) M.fail(lost); if (M.v.stopped) M.gauge = null;
}

function moveTo(e, h) { e.herd.list = e.herd.list.filter(o => o !== e); e.herd = h; h.list.push(e); }
// Push the herd to the ford, see it across, then follow it home. `split` leaves one calf behind at the water.
export function herdStages(o) {
  const put = (M, x, z, h) => { const G = M.G, v = o.bike ? M.bike : M.jeep, s = G.ground.free(x, z, 1.4); v.body.place(s.x, s.z, h); G.vehicles.sync(v, 1); if (!G.player.vehicle) G.vehicles.enter(v); G.cam.snap(h); };
  const shift = (M, x, z, wp) => { M.herd.list.forEach((e, i) => { const s = M.G.ground.free(x + (i % 3 - 1) * 5, z + (i / 3 | 0) * 5, 1.4); e.pos.set(s.x, M.G.ground.heightAt(s.x, s.z, 0), s.z); e.speed = 0; e.stress = 0.1; e.state = 'calm'; }); M.herd.wp = Math.min(wp, M.herd.trail.length - 1); M.herd.drive.x = M.herd.drive.z = 0; };
  const fordWp = M => M.herd.trail.findIndex(w => w[0] === F.x), across = e => e.pos.z < F.z - 26 && Math.abs(e.pos.x - F.x) < 170;
  const leaveCalf = M => { const e = M.herd.list.find(a => a.calf); if (!e) return; const h = M.v.calfHerd = M.G.herd.spawn('calf', 0, 0, [], { trail: M.herd.trail.slice(fordWp(M)), wander: 3, calm: 0.85, passive: true }), s = M.G.ground.free(F.x + 66, F.z + 62, 1); moveTo(e, h); h.stay = { x: s.x, z: s.z, r: 14 }; M.v.calf = e; };
  const list = [
    { id: 'push', goal: 'Drive the herd west to the ford', place(M) { put(M, ...o.start); }, enter(M) { M.go(F.x, F.z + 14, 42); M.say(...o.intro); }, on: { charge(M) { if (!M.v.ch) { M.v.ch = true; M.say('Leela', 'That is a charge! Back off and let them settle.'); } } }, check(M) { const d = dist(M.G.herd.centre(M.herd), F); M.G.hud.sub(d > 60 ? `Herd is ${Math.round(d / 10) * 10} m from the ford` : 'Nearly there'); return M.G.herd.arrived(M.herd, { x: F.x, z: F.z + 6 }, 48) >= 0.6 || count(M.herd, across) >= 2; }, skip(M) { shift(M, F.x + 4, F.z + 30, fordWp(M)); } },
    { id: 'cross', goal: 'Keep them moving across the ford', place(M, fromSave) { shift(M, F.x + 4, F.z + 32, fordWp(M)); put(M, F.x + 34, F.z + 74, headingTo({ x: F.x + 34, z: F.z + 74 }, F)); }, enter(M) { M.go(F.x, F.z - 40, 30); M.say(...o.ford); if (o.split) leaveCalf(M); }, check(M) { const n = count(M.herd, across), t = count(M.herd, () => true); M.G.hud.sub(`${n} of ${t} across`); return n >= t || (n >= t - 1 && M.t > 25); }, skip(M) { shift(M, F.x - 10, F.z - 50, fordWp(M) + 1); } },
  ];
  if (o.split) list.push({ id: 'calf', goal: 'Bring the calf down to the water', place(M) { shift(M, F.x - 12, F.z - 52, fordWp(M) + 1); if (!M.v.calf) leaveCalf(M); const e = M.v.calf, s = M.v.calfHerd.stay; e.pos.set(s.x, M.G.ground.heightAt(s.x, s.z, 0), s.z); put(M, F.x + 100, F.z + 110, 3.7); }, enter(M) { M.herd.stay = { x: F.x - 12, z: F.z - 52, r: 10 }; M.v.calfHerd.stay = null; M.say('Kelu', 'The little one turned back! Gently, sir. No horn if you can help it.'); }, check(M) { const e = M.v.calf; M.target = { x: e.pos.x, z: e.pos.z, r: 1, up: 2 }; M.G.hud.sub(e.stress > 0.55 ? 'She is frightened. Back away' : e.pos.z > F.z + 30 ? 'Get behind her and nudge her to the ford' : 'Nearly across'); if (!across(e)) return false; moveTo(e, M.herd); M.v.calf = null; return true; }, skip(M) { const e = M.v.calf; e.pos.set(F.x - 6, M.G.ground.heightAt(F.x - 6, F.z - 46, 0), F.z - 46); moveTo(e, M.herd); M.v.calf = null; } });
  list.push({ id: 'home', goal: 'Follow them home to the sanctuary', place(M) { shift(M, F.x - 10, F.z - 56, fordWp(M) + 1); put(M, F.x + 10, F.z - 10, Math.PI); }, enter(M) { M.herd.stay = null; M.herd.free = true; M.herd.wp = Math.max(M.herd.wp, fordWp(M) + 1); M.go(P.sanctuary.x, P.sanctuary.z, 70); M.say(...o.home); }, check: M => M.G.herd.arrived(M.herd, P.sanctuary, 72) >= 0.75 && dist(M.G.player.where, M.G.herd.centre(M.herd)) < 190, skip(M) { shift(M, P.sanctuary.x + 12, P.sanctuary.z + 16, 99); } });
  // Checkpoints here only apply when loading; in normal play the scene is already in place.
  return list;
}
