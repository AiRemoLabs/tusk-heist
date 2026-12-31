// The player on foot: movement, health, weapon handling. Vehicles are driven through vehicles.js.
import * as THREE from 'three';
import { Swim } from './swim.js';
import { NECK } from './views.js';
import { clamp, damp, dampAngle, wrap, turnTo } from './util.js';

const BACK = 1.9; // walking backwards
const WALK = 1.75, JOG = 3.9, SPRINT = 6.4, CROUCH = 1.5, AIMING = 1.7;
export const WEAPONS = {
  rifle: { mag: 10, reserve: 70, rate: 0.34, damage: 42, spread: 0.012, aimSpread: 0.0022, kick: 0.016, reload: 2.1, range: 260 },
  pistol: { mag: 12, reserve: 96, rate: 0.2, damage: 24, spread: 0.02, aimSpread: 0.006, kick: 0.01, reload: 1.5, range: 140 },
};
export class Officer {
  constructor(G, actor) {
    this.G = G; this.actor = actor; this.pos = actor.root.position; this.vel = new THREE.Vector3(); this.heading = 0; this.vy = 0; this.grounded = true;
    this.health = 100; this.maxHealth = 100; this.sinceHit = 99; this.crouch = false; this.aim = false; this.vehicle = null; this.speed = 0; this.dead = false; this.god = false; this.light = false; this.step = 0; this.radius = 0.34; this.fireHold = 0; this.cool = 0; this.reloading = 0; this.busy = null; this.lock = false; this.item = 'rifle'; this.point = false; this.wet = 0; this.wetY = 0; this.inWater = false;
    this.seat = null; this.swimming = false; this.swim = new Swim(this, G); this.resupply();
  }
  get weapon() { return this.vehicle ? 'pistol' : 'rifle'; }
  get gun() { return WEAPONS[this.weapon]; }
  get clip() { return this.ammo[this.weapon]; }
  resupply() { this.ammo = { rifle: { mag: 10, reserve: 70 }, pistol: { mag: 12, reserve: 96 } }; this.flares = 6; this.crackers = 14; }
  revive() { this.rise(false); this.health = this.maxHealth; this.dead = false; this.sinceHit = 99; this.reloading = 0; this.busy = null; this.crouch = this.peek = this.hidden = false; this.swim.leave(); this.swim.air = 45; this.vel.set(0, 0, 0); this.actor.set({ dead: false, crouch: false }); }
  teleport(x, z, h = this.heading) {
    this.rise(false); if (this.vehicle) this.G.vehicles.exit(true); this.swim.leave();
    ({ x, z } = this.G.ground.free(x, z, 0.45)); this.pos.set(x, this.G.ground.heightAt(x, z), z); this.vel.set(0, 0, 0); this.vy = 0; this.heading = h; this.actor.root.rotation.set(0, h, 0); this.G.cam.snap(h);
  }
  hurt(n, from, what) {
    if (this.dead || this.god || this.G.cut.active) return;
    this.health -= n; this.sinceHit = 0; this.G.emit('playerHit', { from, n }); if (this.busy) this.cancel(); this.rise();
    if (this.health <= 0) { this.health = 0; this.dead = true; this.G.emit('playerDown', { what }); if (!this.vehicle) this.actor.set({ dead: true, speed: 0 }); }
  }
  // Sitting on a bench or a chair (places: folk.js). E or a movement key stands up again, where he stood before.
  sit(s) {
    const { cam } = this.G; if (this.reloading > 0) this.cancelReload(); this.seat = { ...s, t: 0, from: { x: this.pos.x, y: this.pos.y, z: this.pos.z } }; this.light = false; this.crouch = false; this.aim = this.point = false; this.fireHold = 0; this.vel.set(0, 0, 0); this.turn = 0; this.speed = 0; this.heading = s.rot;
    cam.snap(wrap(s.rot + (this.G.settings.viewFoot === 'first' && Math.abs(s.view) > 1.6 ? 0 : s.view))); this.G.audio.footstep('mud', 0.3);
  }
  rise(back = true) { const s = this.seat; if (!s) return; this.seat = null; if (back) { this.pos.set(s.from.x, s.from.y, s.from.z); this.G.cam.y = null; } this.vy = 0; this.actor.set({ seated: null }); }
  sitting(dt) {
    const s = this.seat, { input, menuOpen } = this.G; s.t += dt; if (s.t > 0.25 && input.enabled && !this.lock && !menuOpen && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].some(k => input.hit(k))) { this.rise(); return; }
    this.pos.set(s.x, s.y, s.z); this.vel.set(0, 0, 0); this.speed = 0; this.grounded = true; this.heading = s.rot; this.actor.root.rotation.set(0, s.rot, 0); this.water(dt, 0); this.actor.set({ seated: 'chair', speed: 0, aim: false, crouch: false, weapon: null, reload: 0, wet: this.wet, wetY: this.wetY });
  }
  // Timed action such as cutting a snare. Moving away cancels it.
  begin(label, time, done) { this.busy = { label, time, t: 0, done, x: this.pos.x, z: this.pos.z }; }
  cancel() { this.busy = null; this.actor.set({ crouch: this.crouch }); }
  update(dt) {
    const { input, cam, ground, colliders, audio } = this.G; this.sinceHit += dt; this.cool = Math.max(0, this.cool - dt);
    if (!this.dead && this.sinceHit > 6) this.health = Math.min(this.maxHealth, this.health + 9 * dt);
    const free = !this.lock && !this.dead && input.enabled && !this.seat;
    if (this.vehicle || this.dead) { this.rise(false); this.swim.leave(); }
    if (free && input.hit('KeyF') && !this.vehicle && !this.swimming) { if (this.item === 'empty') this.take('torch'); else { this.light = !this.light; audio.click(); } } // with the rifle in hand the lamp shines along the barrel
    this.aim = free && input.down('Mouse2') && !this.busy && (!!this.vehicle || this.item === 'rifle');
    this.point = free && !this.vehicle && !this.busy && this.item === 'torch' && (input.down('Mouse0') || input.down('Mouse2')) && !this.G.menuOpen; // holding a mouse button points the torch where you look
    if (!this.swimming) this.weaponUpdate(dt, free);
    if (this.vehicle) { this.hidden = this.peek = false; this.actor.set({ speed: 0, aim: this.aim, aimPitch: cam.pitch, crouch: false }); this.actor.root.visible = true; return; }
    if (this.dead) { this.vel.set(0, 0, 0); this.settle(dt); return; }
    if (this.seat) { this.sitting(dt); return; }
    if (this.swim.update(dt, free)) return;
    if (this.peek) { this.crouch = true; this.peek = false; }
    if (free && input.hit('KeyC')) { this.crouch = !this.crouch; }
    if (this.crouch && (this.aim || this.fireHold > 0) && this.behindCover()) { this.peek = true; this.crouch = false; } // aiming or firing from behind a low wall: up to shoot, down again after
    this.hide(dt);
    let mx = 0, mz = 0; if (free) { mx = input.axis('KeyA', 'KeyD'); mz = input.axis('KeyS', 'KeyW'); }
    // A and D only turn: the view turns and the officer with it, standing or moving. While aiming they stay sideways steps.
    const side = this.aim || this.point, turning = side || this.busy ? 0 : -mx; if (!side) mx = 0;
    this.turn = damp(this.turn || 0, turning * (mz ? 1.9 : 2.3), turning ? 9 : 14, dt); if (Math.abs(this.turn) < 0.02) this.turn = 0; if (this.turn && !side) cam.yaw = wrap(cam.yaw + this.turn * dt);
    if (this.busy) {
      if (mx || mz) this.cancel(); else { this.busy.t += dt; this.actor.set({ crouch: true }); if (this.busy.t >= this.busy.time) { const b = this.busy; this.cancel(); b.done(); } }
    }
    const depth = ground.depthAt(this.pos.x, this.pos.z, this.pos.y), sprint = free && input.down('ShiftLeft') && mz > 0 && !this.aim && !this.point && depth < 0.7; if (sprint) this.crouch = false;
    let max = this.aim ? AIMING : this.crouch ? CROUCH : sprint ? SPRINT : JOG; if (depth > 0.3) max *= clamp(1.15 - depth * 0.45, 0.32, 1);
    if (mz < 0 && !side) max = Math.min(max, BACK);
    const L = Math.hypot(mx, mz), yaw = cam.yaw; let tx = 0, tz = 0;
    if (L) { mx /= L; mz /= L; tx = (Math.sin(yaw) * mz - Math.cos(yaw) * mx) * max; tz = (Math.cos(yaw) * mz + Math.sin(yaw) * mx) * max; }
    // Climbing is slower; faces that are too steep slide the officer back down.
    const e = 0.7, gx = (ground.heightAt(this.pos.x + e, this.pos.z, this.pos.y) - ground.heightAt(this.pos.x - e, this.pos.z, this.pos.y)) / (2 * e), gz = (ground.heightAt(this.pos.x, this.pos.z + e, this.pos.y) - ground.heightAt(this.pos.x, this.pos.z - e, this.pos.y)) / (2 * e), slope = Math.hypot(gx, gz);
    if (L) { const rise = (gx * tx + gz * tz) / Math.max(max, 0.1); if (rise > 0) { const k = clamp(1.12 - rise * 0.62, 0.12, 1); tx *= k; tz *= k; } }
    if (slope > 1.15 && this.grounded) { const k = (slope - 1.15) * 7 / slope; tx -= gx * k; tz -= gz * k; }
    const acc = this.grounded ? (L ? 9 : 12) : 1.5; this.vel.x = damp(this.vel.x, tx, acc, dt); this.vel.z = damp(this.vel.z, tz, acc, dt);
    if (free && input.hit('Space') && this.grounded && !this.busy && depth < 0.6) { this.vy = 4.4; this.grounded = false; this.crouch = false; }
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    const before = { x: this.pos.x, z: this.pos.z }; if (colliders.resolve(this.pos, this.radius, this.pos.y + 0.45, 1.2)) { this.vel.x += (this.pos.x - before.x) / Math.max(dt, 0.008) * 0.6; this.vel.z += (this.pos.z - before.z) / Math.max(dt, 0.008) * 0.6; const s = Math.hypot(this.vel.x, this.vel.z); if (s > max) { this.vel.x *= max / s; this.vel.z *= max / s; } }
    this.G.vehicles.blockWalker(this.pos, this.radius); this.G.herd.blockWalker(this);
    this.pos.x = clamp(this.pos.x, -980, 980); this.pos.z = clamp(this.pos.z, -980, 980);
    this.settle(dt);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    const was = this.heading;
    if (cam.first) this.follow(yaw, L, dt); else if (this.aim || this.point) this.heading = dampAngle(this.heading, yaw, 16, dt); else if (this.cool > 0 && this.fireHold > 0) this.heading = dampAngle(this.heading, yaw, 12, dt); else if (this.turn || mz < 0) this.heading = dampAngle(this.heading, yaw, 13, dt); else if (this.speed > 0.4 && L) this.heading = turnTo(this.heading, Math.atan2(this.vel.x, this.vel.z), 9 * dt);
    this.fireHold = Math.max(0, this.fireHold - dt);
    this.actor.root.rotation.y = this.heading;
    this.actor.set({ speed: this.speed * ((this.aim || this.point) && mz < 0 ? -1 : 1), aim: this.aim || this.point || this.fireHold > 0, aimPitch: this.item === 'torch' && !this.point ? -0.12 : cam.pitch, crouch: this.crouch || !!this.busy, weapon: this.item === 'empty' ? null : this.item, seated: null, reload: this.reloading > 0 ? 1 - this.reloading / this.gun.reload : 0, wet: this.wet, wetY: this.wetY });
    const stepping = Math.min(0.6, Math.max(Math.abs(this.turn), cam.first ? Math.abs(wrap(this.heading - was)) / Math.max(dt, 0.004) : 0) * 0.3); if (mz < 0 && !side) this.actor.set({ speed: -this.speed }); else if (this.speed < stepping) this.actor.set({ speed: stepping }); // small steps while turning on the spot
    if (cam.first) this.actor.set({ aim: this.item === 'rifle' ? !sprint && !this.busy : this.aim || this.point, aimPitch: cam.pitch }); // seen through his own eyes the rifle is held up, ready
    this.water(dt, depth);
    // Footsteps make noise that poachers can hear.
    this.step += this.speed * dt; const stride = this.speed > 5 ? 1.35 : this.crouch ? 0.7 : 0.85;
    if (this.grounded && this.step > stride) { this.step = 0; const surf = ground.surfaceAt(this.pos.x, this.pos.z, this.pos.y); audio.footstep(depth > 0.08 ? 'water' : surf, this.crouch ? 0.25 : this.speed > 5 ? 1 : 0.55); this.G.noise(this.pos.x, this.pos.z, this.crouch ? 2.5 : this.speed > 5 ? 17 : this.speed > 2 ? 9 : 5, 'step', 0.2); if (depth > 0.04) this.wade(depth); }
  }
  // First person: the body turns after the eyes. Standing with free hands he looks round with the head alone and steps
  // round only when that is not enough; walking, or with something raised, the body stays behind the view.
  follow(yaw, moving, dt) {
    const off = wrap(yaw - this.heading), free = !moving && !this.turn && !this.aim && !this.point && this.item !== 'rifle';
    if (Math.abs(off) > NECK.start) this.round = true; else if (Math.abs(off) < 0.08) this.round = false; if (free && !this.round) return;
    this.heading = wrap(this.heading + clamp(off * (1 - Math.exp(-(free ? 5 : 14) * dt)), -NECK.rate * dt, NECK.rate * dt));
  }
  // One step in water: a crown of drops and a ring at the foot that lands.
  wade(depth) {
    this.foot = -(this.foot || 1); const s = Math.sin(this.heading), c = Math.cos(this.heading), x = this.pos.x + c * 0.14 * this.foot + s * 0.25, z = this.pos.z - s * 0.14 * this.foot + c * 0.25, k = clamp(this.speed / 5, 0.25, 1) * (depth > 0.7 ? 0.6 : 1);
    this.G.world.water.splash(x, z, 0.22 + 0.4 * k, this.vel.x * 0.4, this.vel.z * 0.4); this.G.audio.splash(null, 0.25 + 0.45 * k);
  }
  // Dry clothes, unless he is standing in the water.
  dry() { if (this.inWater || this.swimming) return; this.wet = 0; this.wetY = 0; this.actor.set({ wet: 0, wetY: 0 }); }
  // Clothes get wet up to the deepest point, drip after leaving the water and dry in about half a minute.
  water(dt, depth) {
    const w = this.G.world.water; if (depth > 0.04) { this.wetY = Math.max(depth + 0.05, this.wet > 0.05 ? this.wetY : 0); this.wet = 1; if (!this.inWater && this.speed + Math.max(0, -this.vy) > 2.5) { w.splash(this.pos.x, this.pos.z, 0.8, this.vel.x * 0.3, this.vel.z * 0.3); this.G.audio.splash(null, 0.8); } this.inWater = true; this.ring = (this.ring || 0) - dt; if (this.speed < 0.4 && this.ring <= 0) { this.ring = 1.1 + Math.random(); w.ripple(this.pos.x, this.pos.z, 0.3, 0.004); } }
    else { this.inWater = false; this.wet = Math.max(0, this.wet - dt / 32); if (this.wet > 0.35 && Math.random() < dt * 26 * this.wet) { const a = Math.random() * 6.28, r = 0.12 + Math.random() * 0.12; w.drip(this.pos.x + Math.sin(a) * r, this.pos.y + Math.random() * Math.min(1.1, this.wetY), this.pos.z + Math.cos(a) * r, this.pos.y, this.vel.x, this.vel.z); } }
  }
  settle(dt) {
    const y = this.G.ground.heightAt(this.pos.x, this.pos.z, this.pos.y + 0.4), floor = Math.max(y, this.G.layout.WATER_LEVEL - 1.35);
    if (this.pos.y > floor + 0.32 || this.vy > 0) { this.vy -= 9.81 * dt; this.pos.y += this.vy * dt; this.grounded = false; if (this.pos.y <= floor) { if (this.vy < -9) this.hurt((-this.vy - 9) * 9, null, 'fall'); this.pos.y = floor; this.vy = 0; this.grounded = true; } }
    else { this.pos.y = floor > this.pos.y ? damp(this.pos.y, floor, 26, dt) : floor; this.vy = 0; this.grounded = true; }
  }
  weaponUpdate(dt, free) {
    const { input, combat, audio } = this.G, w = this.gun, c = this.clip;
    if (this.reloading > 0) { this.reloading -= dt; if (this.reloading <= 0) { const n = Math.min(w.mag - c.mag, c.reserve); c.mag += n; c.reserve -= n; audio.click(); } }
    if (!free || this.busy) return;
    if (input.hit('KeyG') && !this.vehicle) this.take({ rifle: 'torch', torch: 'empty', empty: 'rifle' }[this.item]);
    else if (input.hit('KeyR') && !this.vehicle && this.item === 'rifle') this.reload();
    const canFire = this.vehicle ? this.aim : this.item === 'rifle';
    if (canFire && input.down('Mouse0') && this.cool <= 0 && this.reloading <= 0 && !this.G.menuOpen) {
      if (c.mag <= 0) { this.reload(); audio.click(); this.cool = 0.3; return; }
      c.mag--; this.cool = w.rate; this.fireHold = 0.7; this.shotAt = this.G.time; this.hidden = false; combat.playerFire(w, this.aim); if (!c.mag) this.reload();
    }
  }
  reload() { const w = this.gun, c = this.clip; if (this.reloading > 0 || c.mag >= w.mag || c.reserve <= 0) return; this.reloading = w.reload; this.G.audio.reload(); }
  // What the officer holds: 'rifle', 'torch' (lit when taken out) or 'empty'.
  take(item) { if (this.item === item) return; if (this.reloading > 0) this.cancelReload(); this.item = item; this.light = item === 'torch'; this.fireHold = 0; this.cool = Math.max(this.cool, 0.35); this.G.audio.whoosh(); if (item !== 'empty') this.G.audio.click(); }
  cancelReload() { this.reloading = 0; this.G.audio.stopReload(); this.G.audio.click(); }
  // Something low enough to shoot over, right in front.
  behindCover() {
    const y = this.G.cam.yaw, d = { x: Math.sin(y), y: 0, z: Math.cos(y) }, c = this.G.ctx.colliders, o = h => ({ x: this.pos.x, y: this.pos.y + h, z: this.pos.z }); return c.raycast(o(0.6), d, 1.7) < 1.69 && c.raycast(o(1.3), d, 1.7) >= 1.69;
  }
  // Hidden: crouching inside a bush, light off, no shot for a moment.
  hide(dt) {
    this.hideT = (this.hideT || 0) - dt; if (this.hideT <= 0) { this.hideT = 0.2; this.inBush = !!this.G.ctx.hides?.some(h => Math.abs(h.x - this.pos.x) < h.r && Math.hypot(h.x - this.pos.x, h.z - this.pos.z) < h.r); }
    this.hidden = this.inBush && this.crouch && !this.light && !this.dead && this.G.time - (this.shotAt ?? -9) > 2.5;
  }
  // Chest position used by enemy aim and sight tests.
  chest(out) { const p = this.vehicle ? this.vehicle.root.position : this.pos; return out.set(p.x, p.y + (this.vehicle ? 1.25 : this.crouch ? 0.8 : 1.3), p.z); }
  get where() { return this.vehicle ? this.vehicle.root.position : this.pos; }
}
