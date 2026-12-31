// Mission engine: stages, checkpoints, retry, failure and completion. The story itself is in story.js.
import { STORY } from './story.js';
import { dist, clamp } from './util.js';
export class Missions {
  constructor(G) {
    this.G = G; this.all = STORY; this.cur = null; this.i = 0; this.target = null; this.route = null; this.herd = null; this.gauge = null; this.v = {}; this.lastId = null;
    G.on('elephantDied', ({ e, by }) => { if (!this.cur || this.over) { return; } if (e.quiet) return; this.fail(by === G.player ? 'You killed one of the elephants' : 'An elephant was killed'); });
    G.on('playerDown', ({ what }) => { const why = { fall: 'You fell', elephant: 'You were caught in a charge', crash: 'You were badly hurt in the crash' }[what] || 'You were shot'; if (this.cur) this.fail(why, 1.6); else setTimeout(() => G.missions.roam(), 1200); });
    for (const k of ['alerted', 'arrested', 'poacherDown', 'surrender', 'vehicleDisabled', 'vehicleArrived', 'charge', 'elephantHurt', 'horn', 'clue']) G.on(k, d => { if (this.cur && !this.over) this.stage?.on?.[k]?.(this, d); });
    G.on('arrested', () => { G.save.stats.arrests++; });
  }
  def(id) { return this.all.find(m => m.id === id); }
  unlocked(id) { const i = this.all.findIndex(m => m.id === id); return i === 0 || this.G.save.done.includes(id) || this.G.save.done.includes(this.all[i - 1].id); }
  next() { return this.all.find(m => !this.G.save.done.includes(m.id)); }
  get stage() { return this.cur?.stages[this.i]; }
  reset() { // remove everything the last mission put in the world
    const { G } = this; if (G.cut.active) { G.cut.done = null; G.cut.finish(); } G.vehicles.exit(true); G.herd.clear(); G.people.clear(); G.clues.clear(); G.combat.clear(); for (const v of [...G.vehicles.list]) G.vehicles.remove(v); G.hud.clearLine(); G.hud.letterbox(false); G.hud.setFade(false); G.avoid.length = 0; G.noises.length = 0; this.target = this.route = this.herd = this.gauge = null; this.herdName = ''; this.hideMarkers = false; this.v = {}; this.over = false; this.timers = []; this.jeep = this.bike = null; G.player.revive(); G.player.resupply(); G.player.lock = false; G.player.light = false; G.sense = 0;
  }
  start(id, stage = 0) {
    const m = this.def(id); if (!m) return; this.reset(); this.cur = m; this.lastId = id; const { G } = this; G.setTime(m.time); if (stage >= m.stages.length || stage < 0) stage = 0; while (stage > 0 && !m.stages[stage].place) stage--;
    this.failed = null; G.hud.show(true); m.setup(this); this.crowd(); this.cp = stage; if (stage > 0) m.stages[stage].place(this); this.enter(stage, stage > 0); G.save.at = { id, stage }; G.persist();
  }
  retry() { if (!this.cur && !this.lastId) return this.roam(); this.start(this.cur?.id || this.lastId, this.cp || 0); }
  roam() { this.reset(); this.cur = null; this.G.hud.show(true); const { G } = this; G.setTime(this.G.save.done.includes('heist') ? 'golden' : 'day'); this.vehicles(); const j = this.jeep, h = j.body.heading, clear = (x, z) => !G.colliders.resolve({ x, z }, 0.55, G.ground.heightAt(x, z) + 0.3, 1.5) && G.vehicles.list.every(v => Math.hypot(v.root.position.x - x, v.root.position.z - z) > 2.8); let spot = null; for (const [lx, lz] of [[3.1, 1.6], [-3.1, 1.6], [3.1, -2.2], [-3.1, -2.2], [0, 4.4], [4.6, 0]]) { const x = j.body.pos.x + Math.cos(h) * lx + Math.sin(h) * lz, z = j.body.pos.z - Math.sin(h) * lx + Math.cos(h) * lz; if (clear(x, z)) { spot = { x, z }; break; } } spot ??= G.ground.free(j.body.pos.x + 4, j.body.pos.z + 3, 0.7); G.player.teleport(spot.x, spot.z, h); G.herd.spawn('roam1', -520, -60, ['cow', 'cow', 'calf', 'cow', 'bull', 'calf'], { stay: 1 }).stay = { x: -500, z: -100, r: 90 }; if (G.save.done.includes('grove')) G.herd.spawn('great', -60, -720, ['tusker'], {}).stay = { x: -60, z: -720, r: 50 }; this.crowd(); G.hud.objective('Free roam', 'The range is yours', 'Open the menu for missions'); this.objText = null; }
  vehicles({ jeep = true, bike = true } = {}) { const { G } = this, a = G.spawns.jeep[0], b = G.spawns.bike[0]; if (jeep) this.jeep = G.vehicles.add('jeep', a.x, a.z, a.rot || 0); if (bike) this.bike = G.vehicles.add('bike', b.x, b.z, b.rot || 0); }
  crowd() { const { G } = this, S = G.spawns; for (const p of S.villagers.slice(0, 5)) G.people.add('villager', p.x, p.z, p.rot || 0, { roam: 6 }); for (const p of S.townsfolk.slice(0, 7)) G.people.add('towns', p.x, p.z, p.rot || 0, { roam: 7 }); G.people.village(S); if (!this.cur) G.people.tour(S.long); G.people.market(S.market); }
  enter(i, fromCheckpoint = false) {
    this.i = i; const s = this.stage, { G } = this; this.t = 0; this.target = null; this.route = null; if (s.place && !fromCheckpoint) { this.cp = i; G.save.at = { id: this.cur.id, stage: i }; G.persist(); if (i) G.hud.toast('Checkpoint', 1.6); } s.enter?.(this, fromCheckpoint); if (s.goal) this.objective(s.goal);
  }
  advance() { if (this.over || !this.cur) return; if (this.i + 1 >= this.cur.stages.length) return this.complete(); this.G.audio.ui(1); this.enter(this.i + 1); }
  // Debug and tests: finish the current stage the way its own skip rule says.
  force() { if (this.G.cut.active) { this.G.cut.skip(); return; } this.stage?.skip?.(this); if (!this.over) this.advance(); }
  complete() { if (this.over) return; const { G } = this, m = this.cur; this.over = true; if (!G.save.done.includes(m.id)) G.save.done.push(m.id); G.save.at = null; const n = this.next(); G.persist(); G.audio.chime(true); this.target = this.route = null; G.emit('missionComplete', { id: m.id }); const show = () => G.showComplete(m, n); if (m.outro) m.outro(this, show); else this.after(1.2, show); }
  fail(why, wait = 1.4) { if (this.over || !this.cur) return; this.over = true; this.G.audio.chime(false); this.G.emit('missionFailed', { id: this.cur.id, why }); this.failed = why; this.after(wait, () => this.G.showFailed(this.cur, why)); }
  after(t, fn) { this.timers.push({ t, fn }); }
  // Helpers for story code.
  objective(text, sub = '') { this.objText = text; this.G.hud.objective(this.cur ? this.cur.chapter : '', text, sub); }
  say(who, text, dur) { this.G.hud.line(who, text, dur); }
  go(x, z, r = 12, o = {}) { this.target = { x, z, r, ...o }; }
  // Keeps the route on the map up to date, whatever the goal is and wherever the player goes.
  guide(dt) { const { G } = this; this.route = G.trail.update(dt, G.player.where, this.over ? null : this.target, !!G.player.vehicle); }
  near(p, r) { return dist(p, this.G.player.where) < r; }
  get at() { return this.target && dist(this.target, this.G.player.where) < this.target.r; }
  cut(shots, done, opt) { this.G.cut.play(shots, done, opt); }
  update(dt) {
    const { G } = this; for (const t of [...this.timers || []]) if ((t.t -= dt) <= 0) { this.timers.splice(this.timers.indexOf(t), 1); t.fn(); }
    this.guide(dt); if (!this.cur || this.over || G.cut.active) return; this.t += dt; const s = this.stage; this.cur.tick?.(this, dt); if (this.over) return; if (s.check?.(this, dt)) this.advance();
  }
}
