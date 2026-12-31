// Test hooks on window.__game. The playthrough script drives the game through these.
import { dist } from './util.js';
export function installDebug(G) {
  const log = G.log = []; for (const k of ['missionComplete', 'missionFailed', 'charge', 'elephantDied', 'elephantHurt', 'arrested', 'poacherDown', 'surrender', 'alerted', 'vehicleDisabled', 'thrown', 'recover', 'playerDown', 'rammedElephant']) G.on(k, d => { log.push({ t: +G.time.toFixed(1), k, id: d.id, why: d.why || d.what || d.how }); if (log.length > 400) log.shift(); });
  window.__game = {
    G, get state() { return G.state; }, log, input: G.input,
    startMission(id, stage = 0) { G.title.stop(); G.menu.close(); G.paused = false; G.mode = 'play'; G.missions.start(id, stage); G.hud.show(true); },
    roam() { G.title.stop(); G.menu.close(); G.paused = false; G.mode = 'play'; G.missions.roam(); G.hud.show(true); },
    skipCutscene() { let n = 0; while (G.cut.active && n++ < 9) G.cut.skip(); }, completeObjective() { G.missions.force(); }, teleport(x, z, h) { G.player.teleport(x, z, h); }, god(v = true) { G.player.god = v; },
    manual(v = true) { window.__manual = v; G.fast = v; }, // stops the real-time loop so step() owns the clock
    step(n = 1, dt = 1 / 60, visual = false) { G.visual = visual; for (let i = 0; i < n; i++) G.update(dt); G.visual = true; },
    key: (c, v) => G.input.key(c, v), mouse: (x, y) => G.input.mouse(x, y), look(yaw, pitch = 0) { G.cam.yaw = yaw; G.cam.pitch = pitch; },
    // Any broken number in the simulation shows up here.
    bad() { const b = [], ok = (n, ...v) => { if (!v.every(Number.isFinite)) b.push(n); }; const p = G.player; ok('player', p.pos.x, p.pos.y, p.pos.z, p.vel.x, p.vel.z, p.health); for (const v of G.vehicles.list) { ok('vehicle', ...v.body.pos.toArray(), ...v.body.quat.toArray(), ...v.body.vel.toArray(), ...v.body.ang.toArray()); if (v.body.nan) b.push('vehicle recovered from NaN'); } for (const e of G.herd.all) ok('elephant', e.pos.x, e.pos.y, e.pos.z, e.speed, e.stress, e.heading); for (const n of G.people.list) ok('person', n.pos.x, n.pos.y, n.pos.z, n.heading); ok('camera', ...G.ctx.camera.position.toArray(), ...G.ctx.camera.quaternion.toArray()); return b; },
  };
}
