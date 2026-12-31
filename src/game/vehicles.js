// All vehicles in the world: player driving, AI drivers on roads, contacts, sounds and dust.
import * as THREE from 'three';
import { VehicleBody, STEP } from './vehicle-physics.js';
import { Follower } from './nav.js';
import { clamp, damp, dist, wrap, lerp } from './util.js';

const P = new THREE.Vector3(), Q = new THREE.Quaternion(), D = new THREE.Vector3();
export class Vehicles {
  constructor(G, make) {
    this.G = G; this.make = make; this.list = []; this.acc = 0;
    // The bridge must be drivable even if its railings have no colliders.
    const { colliders, layout: { BRIDGE: B } } = G.ctx, o = { x: B.x, y: B.y + 0.6, z: B.z };
    for (const s of [1, -1]) if (colliders.raycast(o, { x: s, y: 0, z: 0 }, 5) >= 5) colliders.addBox(B.x + s * (B.width / 2 + 0.12), B.z, 0.12, B.length / 2, 0, B.y - 0.5, B.y + 1.1, 'building');
  }
  add(kind, x, z, h, { variant = 'forest', tune, health = 100, owner = 'player' } = {}) {
    const actor = kind === 'jeep' ? this.make.jeep({ variant }) : this.make.bike(), body = new VehicleBody(kind, actor.spec, this.G.ground, this.G.ctx.colliders, tune);
    const v = { kind, actor, root: actor.root, body, health, maxHealth: health, owner, variant, lights: false, ai: null, driver: null, dustT: 0, horn: 0, ramCool: 0, home: { x, z, h } };
    ({ x, z } = this.G.ground.free(x, z, 1.4)); v.home.x = x; v.home.z = z; this.G.ctx.scene.add(v.root); body.place(x, z, h); this.list.push(v); this.sync(v, 1); return v;
  }
  remove(v) { if (!v) return; if (this.G.player.vehicle === v) this.exit(true); if (v.driver) { v.driver.root.removeFromParent(); } v.sound?.stop(); v.actor.dispose(); v.root.removeFromParent(); this.list = this.list.filter(o => o !== v); }
  sync(v, a) { v.body.transform(a, v.root.position, v.root.quaternion); }
  near(pos, max = 3.6) { let best = null, bd = max; for (const v of this.list) { if (v.ai || v.locked) continue; const d = dist(v.root.position, pos) - v.body.spec.halfLength * 0.5; if (d < bd) { bd = d; best = v; } } return best; }
  // Water round a vehicle: a wave thrown up when it drives in, wash in front of the wheels, and water running off once it is out.
  wash(o, sp, dt) {
    const b = o.body, w = this.G.world.water, s = b.spec, fx = Math.sin(b.heading), fz = Math.cos(b.heading), at = (x, z) => [b.pos.x + fz * x + fx * z, b.pos.z - fx * x + fz * z];
    if (b.depth > 0.06) {
      if (!o.inWater && sp > 3) { const k = clamp(sp / 12, 0.4, 1.3); for (let i = 0; i < 7; i++) { const [x, z] = at((i / 3 - 1) * s.halfWidth * 1.2, s.halfLength * 0.95); w.splash(x, z, k * 1.3, b.vel.x * 0.55, b.vel.z * 0.55); } this.G.audio.splash(o.root.position, 0.7 + 0.5 * k); }
      o.inWater = true; o.wet = 1; o.washT = (o.washT || 0) - dt;
      if (sp > 1.2 && o.washT <= 0) { o.washT = lerp(0.16, 0.05, clamp(sp / 12, 0, 1)); const d = b.speed < 0 ? -1 : 1, side = Math.random() < 0.5 ? -1 : 1, [x, z] = at(side * s.halfWidth, s.halfLength * 0.8 * d); w.splash(x, z, clamp(sp / 14, 0.2, 0.8), b.vel.x * 0.4 + fz * side * sp * 0.12, b.vel.z * 0.4 - fx * side * sp * 0.12); if (Math.random() < 0.3) this.G.audio.splash(o.root.position, clamp(sp / 16, 0.15, 0.6)); }
    } else { o.inWater = false; if (o.wet > 0) { o.wet -= dt / 9; for (let i = 0; i < 3; i++) if (Math.random() < dt * 40 * o.wet) { const [x, z] = at((Math.random() * 2 - 1) * s.halfWidth, (Math.random() * 2 - 1) * s.halfLength * 0.9); w.drip(x, o.root.position.y + 0.25 + Math.random() * 0.3, z, o.root.position.y, b.vel.x, b.vel.z); } } }
  }
  sit(v, human, kind = v.kind) { v.actor.seat.add(human.root); human.root.position.set(0, 0, 0); human.root.rotation.set(0, 0, 0); human.set({ seated: kind, speed: 0, crouch: false, aim: false, weapon: null }); }
  enter(v) {
    const p = this.G.player; if (p.vehicle || p.dead) return; p.cancel(); this.sit(v, p.actor); p.vehicle = v; p.reloading = 0; v.body.driven = true; v.body.asleep = false; v.lights = v.wantLights ?? this.G.ctx.sun.night > 0.35; this.G.audio.engineStart(); this.G.cam.y = null; this.G.cam.yaw = v.body.heading; this.G.emit('enterVehicle', { v });
  }
  exit(force) {
    const p = this.G.player, v = p.vehicle; if (!v) return false; if (!force && Math.abs(v.body.speed) > 7) return false;
    v.body.driven = false; v.body.input = { throttle: 0, brake: 0, steer: 0, hand: 0 }; v.actor.exit.getWorldPosition(P); const h = v.body.heading, vel = v.body.vel;
    if (this.G.ctx.colliders.resolve({ x: P.x, z: P.z }, 0.35, P.y + 0.5, 1)) P.copy(v.root.position).add(D.set(-Math.cos(h), 0, Math.sin(h)).multiplyScalar(-1.9));
    const y = this.G.ground.heightAt(P.x, P.z, v.root.position.y + 0.8); this.G.ctx.scene.add(p.actor.root); p.vehicle = null; v.lights = false; p.actor.root.rotation.set(0, h, 0); p.actor.root.position.set(P.x, y, P.z); p.heading = h; p.vel.set(vel.x * 0.4, 0, vel.z * 0.4); p.vy = 0; p.actor.set({ seated: null, weapon: 'rifle' }); this.G.cam.y = null; this.G.emit('exitVehicle', { v }); return true;
  }
  throwRider(from) { const v = this.G.player.vehicle; if (!v || v.kind !== 'bike') return; const vel = v.body.vel.clone(); this.exit(true); const p = this.G.player; p.vel.set(vel.x * 0.7, 0, vel.z * 0.7); p.vy = 2.6; p.grounded = false; this.G.cam.addShake(0.8); this.G.hud.toast('Knocked off the bike'); this.G.emit('thrown', { from }); }
  recover(v = this.G.player.vehicle) { // put a stuck or drowned vehicle back on the nearest road
    const b = v.body, n = this.G.nav.nearest(b.pos.x, b.pos.z, true), wet = this.G.ground.depthAt(b.pos.x, b.pos.z, b.pos.y) > 0.5, far = n.d > 45 && !wet;
    const s = far ? this.G.ground.free(b.pos.x, b.pos.z, 1.4) : n; b.place(s.x, s.z, far ? b.heading : n.h); this.sync(v, 1); this.G.cam.y = null; this.G.emit('recover', {});
  }
  get stuck() { const v = this.G.player.vehicle; return v && (v.body.stalled || v.body.flipped > 1.2) ? (v.body.stalled ? 'The engine has drowned' : 'Overturned') : null; }
  update(dt) {
    const { input, player: p, audio } = this.G, v = p.vehicle;
    if (v) {
      const i = v.body.input, free = input.enabled && !p.lock && !p.dead;
      i.throttle = free && input.down('KeyW') ? 1 : 0; i.brake = free && input.down('KeyS') ? 1 : 0; i.steer = free ? input.axis('KeyD', 'KeyA') : 0; i.hand = free && (input.down('Space') || input.down('KeyQ')) ? 1 : 0; if (!free) i.brake = Math.abs(v.body.speed) > 0.5 ? 0.6 : 0;
      if (free && input.hit('KeyF')) { v.lights = !v.lights; v.wantLights = v.lights; audio.click(); }
      if (free && input.hit('KeyR') && this.stuck) this.recover();
      const horn = free && input.down('KeyH'); if (horn) { if (!v.horn) this.G.emit('horn', {}); v.horn += dt; this.G.noise(p.where.x, p.where.z, 95, 'horn', 0.15); this.G.people.honk(v); } else v.horn = 0; audio.horn(horn, v.kind);
    } else audio.horn(false);
    for (const o of this.list) if (o.ai) this.drive(o, dt);
    this.acc = Math.min(this.acc + dt, 0.12);
    while (this.acc >= STEP) { this.acc -= STEP; for (const o of this.list) o.body.step(STEP); this.contacts(); }
    const a = this.acc / STEP;
    for (const o of this.list) {
      this.sync(o, a); const b = o.body; o.ramCool = Math.max(0, o.ramCool - dt);
      if (b.impact > 2.2) { const s = b.impact; audio.crash(o.root.position, clamp(s / 14, 0.1, 1)); if (o === v) { this.G.cam.addShake(clamp(s / 14, 0.1, 0.9)); if (s > 9) p.hurt((s - 9) * 2.4, null, 'crash'); if (o.kind === 'bike' && s > 9) this.throwRider(); } else if (o.ai) this.damage(o, s * 0.7, 'crash'); this.G.fx.dust(o.root.position.x, o.root.position.y + 0.4, o.root.position.z, 1.4, 5); }
      b.impact = 0;
      o.actor.set({ water: b.depth, speed: b.speed, steer: b.steer, suspension: b.wheels.map(w => w.visual), lean: o.kind === 'bike' ? b.lean : 0, brake: b.input.brake > 0 || b.input.hand > 0, lights: o.lights });
      const sp = Math.abs(b.speed), engaged = b.driven; if (engaged && !b.stalled) this.G.noise(b.pos.x, b.pos.z, (o.kind === 'jeep' ? 34 : 30) * (0.4 + 0.6 * b.rpm / b.tune.redline) + 6, 'engine', 0.1, o);
      // Dust, mud and spray from the wheels.
      o.dustT -= dt; if (o.dustT <= 0 && (sp > 4 || b.slip > 0.3)) {
        o.dustT = lerp(0.12, 0.035, clamp(sp / 20 + b.slip, 0, 1)); const w = b.wheels[b.wheels.length - 1 - (Math.random() * Math.min(2, b.wheels.length) | 0)];
        if (w?.contact) { if (b.depth > 0.06) this.G.fx.splash(w.px, 0, w.pz, clamp(sp / 11, 0.3, 1.1), b.vel.x * 0.25, b.vel.z * 0.25); else if (w.surface === 'dirt') this.G.fx.dust(w.px, w.pyy + 0.15, w.pz, 0.7 + sp * 0.03, 1); else if (b.slip > 0.35) w.surface === 'tar' ? this.G.fx.smoke(w.px, w.pyy + 0.1, w.pz) : this.G.fx.dust(w.px, w.pyy + 0.1, w.pz, 0.6, 1); }
      }
      this.wash(o, sp, dt);
      if (sp > 1) this.G.world.settlements?.trample?.(b.pos.x, b.pos.z, b.spec.halfWidth, b.vel.x / sp, b.vel.z / sp);
      o.actor.update(dt * (this.G.visual ? 1 : 0)); if (o.health < o.maxHealth * 0.4 && Math.random() < dt * 9) this.G.fx.smoke(b.pos.x, b.pos.y + 0.7, b.pos.z, 1.2);
    }
    audio.engine(v && !v.body.stalled ? { rpm: v.body.rpm / v.body.tune.redline, load: v.body.input.throttle, kind: v.kind, slip: v.body.slip, speed: Math.abs(v.body.speed), surface: v.body.surface } : null);
    const other = this.list.filter(o => o !== v && o.body.driven).sort((x, y) => dist(x.root.position, p.where) - dist(y.root.position, p.where))[0]; audio.otherEngine(other ? { rpm: other.body.rpm / other.body.tune.redline, pos: other.root.position, kind: other.kind } : null);
  }
  damage(v, n, how) { if (v.health <= 0) return; v.health = Math.max(0, v.health - n); if (v.health === 0) { v.body.power = 0; this.G.emit('vehicleDisabled', { v, how }); } }
  // AI driver: follows a route with speed set by the bends ahead.
  assign(v, driver, path, opt = {}) { if (driver) { this.sit(v, driver); v.driver = driver; } v.ai = { f: new Follower(path), top: 17, look: 0, stuck: 0, brave: 5.2, rubber: null, ...opt }; v.body.driven = true; v.body.asleep = false; v.lights = this.G.ctx.sun.night > 0.3; }
  drive(v, dt) {
    const a = v.ai, b = v.body, i = b.input, sp = Math.abs(b.speed); a.f.update(b.pos.x, b.pos.z);
    if (a.stop || v.health <= 0 || (a.f.done && !a.loop)) { i.throttle = 0; i.brake = b.speed > 0.6 ? 0.8 : 0; i.hand = sp < 1.5 ? 1 : 0; i.steer = 0; if (a.f.done && !a.arrived) { a.arrived = true; this.G.emit('vehicleArrived', { v }); } return; }
    let top = a.top; if (a.rubber) top *= a.rubber(v); const lost = a.f.off > 16, want = lost ? 7 : Math.min(top, Math.sqrt(a.brave / Math.max(0.0035, a.f.bend(9 + sp * 1.7)))), t = lost ? a.f.path[a.f.i] : a.f.ahead(3.8 + sp * 0.46), e = wrap(Math.atan2(t.x - b.pos.x, t.z - b.pos.z) - Math.atan2(b.vel.x + Math.sin(b.heading) * 3, b.vel.z + Math.cos(b.heading) * 3));
    a.lost = lost ? (a.lost || 0) + dt : 0; if (a.lost > 2.4) { const n = a.f.path[a.f.i], m = a.f.ahead(10); b.place(n.x, n.z, Math.atan2(m.x - n.x, m.z - n.z) || b.heading); a.lost = 0; a.tries = 0; return; }
    if (a.back > 0) { a.back -= dt; i.throttle = 0; i.brake = 1; i.steer = -Math.sign(wrap(Math.atan2(t.x - b.pos.x, t.z - b.pos.z) - b.heading)) || 1; i.hand = 0; return; }
    i.steer = clamp(e * 2.6, -1, 1); i.throttle = b.speed < want ? clamp((want - b.speed) * 0.6 + 0.25, 0, 1) : 0; i.brake = b.speed > want + 1.5 ? clamp((b.speed - want) * 0.25, 0, 1) : 0; i.hand = 0;
    a.stuck = sp < 0.8 ? a.stuck + dt : 0; if (a.stuck > 1.6) { a.stuck = 0; a.back = 1.5; a.tries = (a.tries || 0) + 1; }
    if (b.flipped > 2.5 || b.stalled || (a.tries > 4 && dist(b.pos, this.G.player.where) > 40)) { const n = a.f.ahead(4), m = a.f.ahead(12); b.place(n.x, n.z, Math.atan2(m.x - n.x, m.z - n.z) || b.heading); a.tries = 0; }
  }
  contacts() {
    const L = this.list;
    for (let i = 0; i < L.length; i++) {
      const A = L[i]; if (!A.body.driven && A.body.asleep) continue;
      for (let j = 0; j < L.length; j++) {
        if (i === j || (j < i && !(L[j].body.asleep && !L[j].body.driven))) continue; const B = L[j]; if (dist(A.body.pos, B.body.pos) > 6 || Math.abs(A.body.pos.y - B.body.pos.y) > 2) continue;
        for (const a of A.body.circles()) for (const b of B.body.circles()) {
          const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz), pen = a.r + b.r - d; if (pen <= 0 || d < 1e-4) continue; const nx = dx / d, nz = dz / d, cx = b.x + nx * b.r, cz = b.z + nz * b.r;
          const rel = (A.body.vel.x - B.body.vel.x) * nx + (A.body.vel.z - B.body.vel.z) * nz, ma = A.body.tune.mass, mb = B.body.tune.mass, wa = mb / (ma + mb);
          A.body.pos.x += nx * pen * wa; A.body.pos.z += nz * pen * wa; B.body.pos.x -= nx * pen * (1 - wa); B.body.pos.z -= nz * pen * (1 - wa); B.body.asleep = false;
          if (rel < 0) { const J = -1.15 * rel * ma * mb / (ma + mb); A.body.impulse(nx * J, 0, nz * J, cx, A.body.pos.y, cz); B.body.impulse(-nx * J, 0, -nz * J, cx, B.body.pos.y, cz); if (-rel > 1.5) { const s = -rel; A.body.impact = Math.max(A.body.impact, s * 0.55 * (wa * 2)); B.body.impact = Math.max(B.body.impact, s * 0.55 * ((1 - wa) * 2)); if (s > 2.5 && A.ramCool <= 0) { A.ramCool = B.ramCool = 0.5; const pv = this.G.player.vehicle; if (A === pv) this.damage(B, s * 3.2 * wa * 2 * (ma / 1550), 'ram'); else if (B === pv) this.damage(A, s * 3.2 * (1 - wa) * 2 * (mb / 1550), 'ram'); this.G.emit('ram', { A, B, s }); } } }
        }
      }
      // People and elephants.
      const b = A.body, sp = b.vel.length();
      this.G.herd.blockVehicle(A);
      if (sp > 1.5) this.G.people.hitByVehicle(A, sp);
    }
  }
  blockWalker(pos, r) { // keep a person out of parked and moving vehicles
    let hit = false; for (const v of this.list) { if (dist(v.body.pos, pos) > 5 || Math.abs(v.body.pos.y - pos.y) > 2.2) continue; for (const c of v.body.circles()) { const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz) || 1e-4, pen = r + c.r - d; if (pen > 0) { hit = true; pos.x += dx / d * pen; pos.z += dz / d * pen; } } } return hit;
  }
}
