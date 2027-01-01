// Ties the game together: owns the world state, runs one update per frame and exposes test hooks.
import * as THREE from 'three';
import { createGround } from './ground.js'; import { createNav } from './nav.js'; import { createTrail } from './trail.js'; import { createInput } from './input.js';
import { Officer } from './officer.js'; import { CameraRig } from './camera-rig.js'; import { Vehicles } from './vehicles.js'; import { Herds } from './herd.js'; import { People } from './people.js'; import { Combat } from './combat.js'; import { FX } from './fx.js'; import { Clues } from './clues.js'; import { Audio } from './audio.js'; import { Voices } from './voices.js'; import { Hud } from './hud.js'; import { Menu } from './menu.js'; import { Cutscene } from './cutscene.js'; import { Missions } from './missions.js'; import { createMap } from './map.js'; import { TitleShots } from './title.js'; import { loadSave, writeSave } from './save.js'; import { fillSpawns } from './spawns.js'; import { Lamps } from './lamps.js'; import { installDebug } from './debug.js'; import { dist, clamp } from './util.js';
import { Views } from './views.js'; import { Mirrors } from './mirrors.js'; import { EyePreview } from './eye-preview.js'; import { Wardrobe } from './wardrobe.js'; import { DayTime } from './daytime.js'; import { ToRoad } from './to-road.js';

export function createGame(ctx, world, make) {
  const L = {}, G = { ctx, world, layout: ctx.layout, colliders: ctx.colliders, pipeline: world.pipeline, v3: (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), time: 0, noises: [], avoid: [], lightCones: [], prompts: [], sense: 0, mode: 'title', paused: false, visual: true, fast: false, stats: { shots: 0 }, state: {}, known: new Set(['viewpoint', 'village', 'farms', 'town', 'sanctuary']),
    on(k, fn) { (L[k] ??= []).push(fn); }, emit(k, d = {}) { for (const f of L[k] || []) f(d); ctx.events?.dispatchEvent(new CustomEvent('game:' + k, { detail: d })); } };
  G.save = loadSave(); G.settings = G.save.settings; G.persist = () => { if (!G.noSave) writeSave(G.save); };
  G.ground = createGround(ctx); G.nav = createNav(ctx.layout); G.trail = createTrail(G); G.spawns = fillSpawns(ctx, world.settlements?.spawns, G.ground); G.riverPath = ctx.layout.samplePath(ctx.layout.RIVER.points, 24);
  G.input = createInput(ctx.renderer.domElement, () => G.mode === 'play' && !G.paused); G.audio = new Audio(G); G.audio.vol = G.settings.volume; G.voices = new Voices(G); G.cut = new Cutscene(G); G.hud = new Hud(G); G.fx = new FX(G); G.combat = new Combat(G); G.lamps = new Lamps(G);
  // A sound the AI can hear: position, radius, kind, how long it lasts and who caused it (null for the player).
  G.noise = (x, z, r, kind, t = 0.2, by = null) => { if (by && by === G.player?.vehicle) by = null; for (const n of G.noises) if (n.kind === kind && n.by === by && kind !== 'shot' && Math.hypot(n.x - x, n.z - z) < 6) { n.t = t; n.x = x; n.z = z; n.r = r; return; } G.noises.push({ x, z, r, kind, t, by }); };
  G.vehicles = new Vehicles(G, make); G.herd = new Herds(G, make.elephant); G.people = new People(G, make.human); G.clues = new Clues(G);
  const officer = make.human({ role: 'officer', seed: 1 }); officer.set({ weapon: 'rifle' }); ctx.scene.add(officer.root); G.cam = new CameraRig(G); G.player = new Officer(G, officer); G.missions = new Missions(G); G.map = createMap(G); G.menu = new Menu(G); G.title = new TitleShots(G);
  Object.defineProperty(G, 'menuOpen', { get: () => G.menu.open || !!G.menu.mapOn });
  G.setSetting = (k, v) => { G.settings[k] = v; if (k === 'volume') G.audio.volume(v); if (k === 'music' && !G.fast) G.audio.start(); if (k === 'voice' && v === 'off') G.voices.hush(); if (k === 'musicVol') G.audio.music?.volume(v); if (k === 'quality') { ctx.quality.level = v; ctx.quality.pixelRatio = Math.min(devicePixelRatio || 1, v === 'high' ? 1.25 : 1); world.pipeline.setQuality(v); } G.persist(); };

  // Screens.
  G.begin = fn => { G.input.clear(); G.audio.start(); G.title.stop(); G.menu.close(); G.menu.map(false); G.hud.setFade(true); G.paused = false; G.mode = 'play'; const go = () => { fn(); G.hud.show(true); G.hud.setFade(false); }; G.fast ? go() : setTimeout(go, 520); if (!G.input.locked && !G.fast) G.input.lock(); };
  G.pause = () => { if (G.mode !== 'play' || G.paused) return; G.paused = true; G.input.clear(); G.audio.horn(false); G.menu.pause(); G.input.unlock(); };
  G.resume = () => { G.paused = false; G.menu.close(); G.input.clear(); G.input.lock(); };
  G.showFailed = (m, why) => { G.paused = true; G.input.clear(); G.input.unlock(); G.menu.failed(m, why); };
  G.showComplete = (m, n) => { G.paused = true; G.hud.letterbox(false); G.hud.show(false); G.input.clear(); G.input.unlock(); G.menu.complete(m, n); };
  G.toTitle = () => { G.missions.reset(); G.missions.cur = null; G.paused = false; G.mode = 'title'; G.hud.show(false); G.hud.setFade(false); G.input.unlock(); G.title.start(); G.menu.title(); };
  G.input.onUnlock = () => { if (G.mode === 'play' && !G.paused && !G.menu.mapOn && !G.fast) G.pause(); };
  addEventListener('keydown', e => {
    if (e.repeat) return; if (e.code === 'Escape') { if (G.menu.mapOn) { G.menu.map(false); G.input.lock(); } else if (G.mode === 'play' && !G.paused) G.pause(); else if (G.menu.view === 'pause') G.resume(); else if (['missions', 'settings', 'controls', 'eyes', 'credits'].includes(G.menu.view)) G.menu.act('back'); }
    if (e.code === 'KeyM' && G.mode === 'play' && !G.paused && !G.cut.active) { const on = !G.menu.mapOn; G.menu.map(on); G.input.clear(); if (!on) G.input.lock(); }
  });
  G.on('playerHit', ({ from, n }) => { G.hud.hurt(from); G.cam.addShake(clamp(n / 40, 0.15, 0.8)); }); G.on('elephantHurt', () => { if (G.missions.cur) G.hud.toast('An elephant is hurt', 1.6); });

  // What the E key would do right now, and the prompts to show.
  function interact(dt) {
    const p = G.player, i = G.input, P = G.prompts = []; if (p.dead || G.cut.active || G.missions.over || p.lock) return; const E = i.hit('KeyE'); G.toRoad.update(dt);
    if (p.vehicle) { const v = p.vehicle; if (G.vehicles.stuck) P.push(['R', `${G.vehicles.stuck}. Winch back to the road`]); if (Math.abs(v.body.speed) < 7) { if (Math.abs(v.body.speed) < 2.5 || G.missions.t < 6) P.push(['E', 'Get out']); if (E) G.vehicles.exit(); } if (G.missions.herd && dist(v.root.position, G.herd.centre(G.missions.herd)) < 95) P.push(['H', 'Horn']); }
    else if (p.seat) { P.push(['E', 'Stand up']); if (E) p.rise(); }
    else if (!p.busy) {
      const a = G.people.canArrest(), talk = G.people.list.find(n => n.talk && !n.down && dist(n.pos, p.pos) < 3), c = G.clues.nearest(p.pos), v = G.vehicles.near(p.pos), ds = q => dist(q, p.pos), chair = !p.swimming && G.spawns.seats.filter(q => ds(q) < q.reach && Math.abs(q.y - p.pos.y) < 1.4).sort((m, n) => ds(m) - ds(n))[0];
      if (a) { P.push(['E', a.fatal ? 'Kill him silently' : a.surrendered ? 'Arrest' : 'Take him quietly']); if (E && a.fatal) p.begin('Taking him down…', 0.6, () => { if (!a.down) { G.people.takeDown(a, 'quiet'); G.audio.thud(a.pos); G.hud.hit(true); } }); else if (E) p.begin('Cuffing…', a.surrendered ? 1.1 : 0.7, () => { G.people.arrest(a); G.hud.toast('Arrested', 1.4); }); } else if (talk) { P.push(['E', 'Talk']); if (E) { const f = talk.talk; talk.talk = null; f(talk); } } else if (c) { P.push(['E', c.verb]); if (E) G.clues.use(c); } else if (chair && !(v && dist(v.root.position, p.pos) < ds(chair))) { P.push(['E', 'Sit down']); if (E) p.sit(chair); } else if (v) { P.push(['E', v.kind === 'jeep' ? 'Drive the jeep' : 'Ride the bike']); if (E) G.vehicles.enter(v); }
      if (G.clues.list.some(c => !c.done && dist(c.pos, p.pos) < 60) && G.sense <= 0) P.push(['X', 'Forest sense']); if (p.item === 'rifle' && p.clip.mag === 0 && p.clip.reserve > 0 && p.reloading <= 0) P.push(['R', 'Reload']); if (G.missions.herd && dist(p.pos, G.herd.centre(G.missions.herd)) < 60) P.push(['H', 'Shout']);
    }
    if (i.hit('KeyX')) { G.sense = 7; G.audio.ui(2); } if (!p.vehicle && i.hit('KeyH') && G.time - (G.lastShout || -9) > 0.9) { G.lastShout = G.time; if (!G.voices.call()) G.audio.shout(); G.noise(p.pos.x, p.pos.z, 48, 'shout', 1); }
    // T: a tap throws a firecracker, holding it throws a flare.
    if (p.swimming) P.push(['Shift W', 'Up'], ['Shift S', 'Dive']); else if (i.down('KeyT')) { G.gHold = (G.gHold || 0) + dt; if (G.gHold > 0.32 && !G.gDone) { G.gDone = true; G.combat.throwItem('flare'); } } else { if (i.up('KeyT') && !G.gDone) G.combat.throwItem('cracker'); G.gHold = 0; G.gDone = false; }
  }
  G.views = new Views(G); G.mirrors = new Mirrors(G); G.eyes = new EyePreview(G, make); G.day = new DayTime(G); G.toRoad = new ToRoad(G); G.wardrobe = new Wardrobe(G);
  const disturb = ctx.disturbers, shared = new WeakMap();
  function shareDisturbers() { // the eight things nearest to the camera that move grass, water and mist
    const c = ctx.camera.position, D = []; const add = (who, x, y, z, r, vx, vz, kind) => { const d = Math.hypot(x - c.x, z - c.z); if (d < 130) { let o = shared.get(who); if (!o) shared.set(who, o = {}); Object.assign(o, { x, y, z, r, vx, vz, kind, d }); D.push(o); } }; // one lasting object per actor, as the pipeline needs
    const p = G.player; if (!p.vehicle) add(p, p.pos.x, p.pos.y, p.pos.z, 0.5, p.vel.x, p.vel.z, 'player'); for (const v of G.vehicles.list) add(v, v.root.position.x, v.root.position.y, v.root.position.z, v.kind === 'jeep' ? 1.7 : 0.8, v.body.vel.x, v.body.vel.z, 'vehicle'); for (const e of G.herd.all) if (!e.dead) add(e, e.pos.x, e.pos.y, e.pos.z, e.r * 1.2, Math.sin(e.heading) * e.speed, Math.cos(e.heading) * e.speed, 'elephant'); for (const n of G.people.list) if (!n.down && !n.seated && n.speed > 0.5) add(n, n.pos.x, n.pos.y, n.pos.z, 0.5, n.vx, n.vz, 'player'); D.sort((a, b) => a.d - b.d); disturb.length = 0; for (const o of D.slice(0, 8)) disturb.push(o);
  }
  function music() { const m = G.missions, p = G.player; let l = m.cur?.mood?.(m) ?? 0; if (G.mode === 'title') l = 0.02; const foes = G.people.list.filter(n => n.state === 'fight' && !n.down && !n.surrendered && dist(n.pos, p.where) < 90).length; if (foes) l = Math.max(l, 0.55 + foes * 0.07); if (G.herd.all.some(e => e.state === 'charge')) l = Math.max(l, 0.6); if (G.audio.music) G.audio.music.set(m.v?.grief ? 'grief' : 'calm', G.paused ? 0.05 : Math.min(1, l)); }

  G.update = dt => {
    G.views.frame(); G.wardrobe.frame(); G.day.update(dt);
    dt = Math.min(dt, 1 / 20); if (!(dt > 0)) return; if (G.eyes.on) { G.eyes.update(dt); G.audio.update(dt); music(); G.input.endFrame(); return; } if (G.mode === 'title') { G.time += dt; G.herd.update(dt); G.title.update(dt); G.fx.update(dt); G.lamps.update(dt); G.audio.update(dt); shareDisturbers(); music(); return; }
    if (G.paused || G.menu.mapOn) { G.audio.engine(null); G.audio.otherEngine(null); G.audio.update(dt); music(); if (G.menu.mapOn) { G.missions.guide(dt); G.menu.drawMap(); } G.input.endFrame(); return; }
    G.time += dt; G.sense = Math.max(0, G.sense - dt); for (const n of G.noises) n.t -= dt; for (let i = G.noises.length - 1; i >= 0; i--) if (G.noises[i].t <= 0) G.noises.splice(i, 1);
    if (G.cut.active) { if (G.cut.t + G.cut.i > 0.4 && (G.input.hit('Space') || G.input.hit('Enter') || G.input.hit('KeyE'))) G.cut.skip(); }
    G.lamps.cones(); interact(dt); G.vehicles.update(dt); G.player.update(dt); G.player.actor.update(G.visual ? dt : 0); G.herd.update(dt); G.people.update(dt); G.combat.update(dt); G.missions.update(dt); G.fx.update(dt); if (G.cut.active) G.cut.update(dt); else G.cam.update(dt); world.pipeline.under?.(G.cut.active ? false : ctx.camera.position.y < 0 && G.player.swimming); G.lamps.update(dt); shareDisturbers();
    G.hud.tick(dt); if (G.visual) { G.hud.update(dt); G.audio.update(dt); music(); } G.input.endFrame(); Object.assign(G.state, { mode: G.mode, mission: G.missions.cur?.id ?? null, stage: G.missions.stage?.id ?? null, over: !!G.missions.over, health: G.player.health });
  };
  installDebug(G); G.title.start(); G.menu.title(); if (G.settings.quality !== ctx.quality.level) { ctx.quality.level = G.settings.quality; world.pipeline.setQuality(G.settings.quality); }
  return G;
}
