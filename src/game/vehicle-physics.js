// Rigid-body vehicle with ray-style suspension, slip-based tyres and a geared engine.
// Four wheels for the jeep, two for the bike (which is balanced by a roll controller).
// Always advanced with a fixed step, so behaviour does not depend on frame rate.
import * as THREE from 'three';
import { clamp, damp, smooth } from './util.js';

export const STEP = 1 / 120;
const G = 9.81;
export const TUNES = {
  jeep: { mass: 1550, cg: 0.62, freq: 1.75, zeta: 0.42, travel: 0.2, antiRoll: 0.55, torque: 330, idle: 850, redline: 4700, gears: [3.7, 2.25, 1.45, 1.0], final: 4.0, reverse: 3.6, drive: [0.42, 0.58], maxPull: 0.72,
    brake: 0.95, steer: 0.80, steerFast: 0.10, steerHold: 9.5, steerRate: 5, cd: 2.2, grip: 1.3, rear: 1.2, offroad: 1.1, rollCentre: 0.93, inertia: [1.15, 1.1, 1.3], stall: 1.05 },
  bike: { mass: 225, cg: 0.6, freq: 2.0, zeta: 0.5, travel: 0.24, antiRoll: 0, torque: 37, idle: 1300, redline: 8600, gears: [2.8, 2.0, 1.55, 1.25, 1.02], final: 8.0, reverse: 1.2, drive: [0, 1], maxPull: 0.62,
    brake: 0.85, steer: 0.78, steerFast: 0.012, steerHold: 10.5, steerRate: 4, steerBack: 3.2, turnG: 0.8, yawHold: 6, maxLean: 0.22, catch: 2.2, cd: 0.62, grip: 1.42, front: 1.3, rear: 1.08, handGrip: 0.85, offroad: 1.24, rollCentre: 1, inertia: [1.2, 1.5, 1.4], stall: 0.85 },
};
const GRIP = { tar: 1.0, dirt: 0.8, grass: 0.7, rock: 0.82, mud: 0.52, water: 0.5 };
const ROLLING = { tar: 0.012, dirt: 0.022, grass: 0.042, rock: 0.03, mud: 0.085, water: 0.07 };

const v = new THREE.Vector3(), r = new THREE.Vector3(), n = new THREE.Vector3(), F = new THREE.Vector3(), fwd = new THREE.Vector3(), side = new THREE.Vector3(), T = new THREE.Vector3(), pt = new THREE.Vector3(), q = new THREE.Quaternion(), iq = new THREE.Quaternion(), up = new THREE.Vector3(), tmp = new THREE.Vector3();

export class VehicleBody {
  constructor(kind, spec, ground, colliders, tuneOver) {
    Object.assign(this, { kind, spec, ground, colliders, tune: { ...TUNES[kind], ...tuneOver } });
    const t = this.tune, wheels = spec.wheels, cz = wheels.reduce((a, w) => a + w.z, 0) / wheels.length;
    this.cg = new THREE.Vector3(0, t.cg, cz);
    this.wheels = wheels.map(w => ({ x: w.x, z: w.z, front: w.z > cz, side: Math.sign(w.x), comp: 0, load: 0, contact: false, slip: 0, visual: 0, surface: 'dirt' }));
    this.per = t.mass / wheels.length; this.k = this.per * (2 * Math.PI * t.freq) ** 2; this.c = 2 * t.zeta * Math.sqrt(this.k * this.per); this.sag = G / (2 * Math.PI * t.freq) ** 2;
    const w = spec.halfWidth * 2, l = spec.halfLength * 2, h = Math.max(0.8, spec.height * 0.7), m = t.mass / 12;
    this.I = new THREE.Vector3(m * (h * h + l * l) * t.inertia[0], m * (w * w + l * l) * t.inertia[1], m * (w * w + h * h) * t.inertia[2]);
    this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.vel = new THREE.Vector3(); this.ang = new THREE.Vector3();
    this.prevPos = new THREE.Vector3(); this.prevQuat = new THREE.Quaternion();
    this.input = { throttle: 0, brake: 0, steer: 0, hand: 0 };
    this.steer = 0; this.gear = 1; this.rpm = t.idle; this.shift = 0; this.stalled = false; this.speed = 0; this.lean = 0; this.yawRate = 0; this.latAcc = 0; this.airTime = 0; this.depth = 0; this.slip = 0; this.surface = 'dirt';
    this.asleep = false; this.flipped = 0; this.impact = 0; this.power = 1; this.waterTime = 0;
    this.radii = []; const cr = spec.halfWidth * 0.98, span = Math.max(0, spec.halfLength - cr), cnt = kind === 'jeep' ? 3 : 2;
    for (let i = 0; i < cnt; i++) this.radii.push({ z: -span + 2 * span * i / (cnt - 1), r: Math.max(cr, 0.32) });
  }
  place(x, z, heading, y) {
    const gy = this.ground.heightAt(x, z, y ?? 1e9);
    this.ground.normalAt(x, z, gy + 1, n);
    this.quat.setFromAxisAngle(tmp.set(0, 1, 0), heading);
    this.quat.premultiply(q.setFromUnitVectors(tmp.set(0, 1, 0), n));
    this.pos.copy(tmp.copy(this.cg).applyQuaternion(this.quat)).add(v.set(x, gy + 0.03, z));
    this.vel.set(0, 0, 0); this.ang.set(0, 0, 0); this.steer = this.lean = this.flipped = this.airTime = this.waterTime = 0; this.gear = 1; this.stalled = false; this.asleep = false; this.rpm = this.tune.idle;
    this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat); this._good = null;
  }
  get heading() { fwd.set(0, 0, 1).applyQuaternion(this.quat); return Math.atan2(fwd.x, fwd.z); }
  get upY() { return 1 - 2 * (this.quat.x ** 2 + this.quat.z ** 2); }
  // Model origin (ground contact centre) for the given blend between the last two steps.
  transform(a, outPos, outQuat) {
    outQuat.slerpQuaternions(this.prevQuat, this.quat, a);
    outPos.lerpVectors(this.prevPos, this.pos, a).sub(tmp.copy(this.cg).applyQuaternion(outQuat));
  }
  impulse(jx, jy, jz, px, py, pz) { // world impulse at world point
    this.vel.x += jx / this.tune.mass; this.vel.y += jy / this.tune.mass; this.vel.z += jz / this.tune.mass;
    r.set(px - this.pos.x, py - this.pos.y, pz - this.pos.z); T.copy(r).cross(v.set(jx, jy, jz));
    iq.copy(this.quat).conjugate(); T.applyQuaternion(iq); T.x /= this.I.x; T.y /= this.I.y; T.z /= this.I.z; this.ang.add(T.applyQuaternion(this.quat)); this.asleep = false;
  }
  step(dt = STEP) {
    this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat);
    const inp = this.input, t = this.tune;
    if (this.asleep) { if (inp.throttle || inp.brake || Math.abs(inp.steer) > 0.01) this.asleep = false; else return; }
    iq.copy(this.quat).conjugate();
    const f0 = fwd.set(0, 0, 1).applyQuaternion(this.quat).clone(); up.set(0, 1, 0).applyQuaternion(this.quat); const u0 = up.clone();
    const vf = this.vel.dot(f0), sp = Math.abs(vf); this.speed = vf;
    // Steering narrows with speed.
    let lim = t.steerFast + (t.steer - t.steerFast) / (1 + (sp / t.steerHold) ** 2);
    // The bike's bars turn only as far as the tyres can use at this speed (side force `turnG`), so a tap stays a small correction.
    if (t.turnG) lim = Math.min(t.steer, this.spec.wheelbase * t.turnG * G / Math.max(1, sp * sp) + t.steerFast);
    this.steer = damp(this.steer, clamp(inp.steer, -1, 1) * lim, t.steerRate * (Math.abs(inp.steer) < 0.1 || t.steerBack && inp.steer * this.steer < 0 ? t.steerBack || 1.8 : 1), dt);
    // Pedals: brake input turns into reverse once stopped.
    let thr = inp.throttle, brk = inp.brake, dir = 1;
    if (brk > 0 && vf < 1.2 && !thr) { dir = -1; thr = brk * 0.7; brk = 0; } else if (thr > 0 && vf < -1) { brk = thr; thr = 0; }
    // Water: a deep ford kills the engine.
    this.depth = this.ground.depthAt(this.pos.x, this.pos.z, this.pos.y);
    if (this.depth > t.stall) { this.waterTime += dt; if (this.waterTime > 0.35) this.stalled = true; } else this.waterTime = 0;
    if (this.stalled) thr = 0;
    // Engine and gearbox.
    const ratio = (dir < 0 ? t.reverse : t.gears[this.gear - 1]) * t.final, wr = this.spec.wheelRadius;
    const wheelRpm = sp / wr * 9.549 * ratio; this.shift = Math.max(0, this.shift - dt);
    const target = this.stalled ? 0 : clamp(Math.max(wheelRpm * (1 + this.slip * 0.25 * thr), t.idle + thr * t.redline * (sp < 6 ? 0.3 : 0.08)), t.idle * 0.95, t.redline * 1.03);
    this.rpm = damp(this.rpm, target, this.shift > 0 ? 6 : 14, dt);
    if (dir > 0 && this.shift <= 0) {
      if (wheelRpm > t.redline * (0.62 + 0.3 * thr) && this.gear < t.gears.length) { this.gear++; this.shift = 0.28; }
      else if (this.gear > 1 && sp / wr * 9.549 * t.gears[this.gear - 2] * t.final < t.redline * (0.42 + 0.22 * thr)) { this.gear--; this.shift = 0.2; }
    }
    const x = this.rpm / t.redline, tq = t.torque * this.power * clamp(0.62 + 1.35 * x - 1.05 * x * x, 0.2, 1) * (wheelRpm > t.redline ? 0 : 1);
    let pull = Math.min(thr * tq * ratio / wr, t.mass * G * t.maxPull) * (this.shift > 0 ? 0.25 : 1) * dir; if (dir < 0 && sp > 7) pull = 0;
    F.set(0, -t.mass * G, 0); const Fx = F.clone(), Tq = new THREE.Vector3();
    let contacts = 0, slipMax = 0, latSum = 0;
    // Suspension compression first, so the anti-roll bar can compare sides.
    for (const w of this.wheels) {
      pt.set(w.x, 0, w.z).sub(this.cg).applyQuaternion(this.quat).add(this.pos);
      w.py = this.ground.heightAt(pt.x, pt.z, pt.y + 0.5); this.ground.normalAt(pt.x, pt.z, pt.y + 0.5, n); w.n = (w.n || new THREE.Vector3()).copy(n);
      const gap = (w.py - pt.y) * n.y / Math.max(0.3, u0.dot(n)); w.comp = this.sag + gap; w.visual = clamp(gap, -0.16, 0.16); w.px = pt.x; w.pz = pt.z; w.pyy = Math.max(pt.y, w.py); w.contact = w.comp > 0 && u0.dot(n) > 0.25;
      if (w.contact) contacts++;
    }
    for (const w of this.wheels) {
      if (!w.contact) { w.slip = 0; w.load = 0; continue; }
      r.set(w.px - this.pos.x, w.pyy - this.pos.y, w.pz - this.pos.z);
      v.copy(this.ang).cross(r).add(this.vel);
      const nv = v.dot(w.n), comp = Math.min(w.comp, this.sag + t.travel);
      let N = this.k * comp - this.c * nv * (nv > 0 ? 1.15 : 0.85); if (w.comp > this.sag + t.travel) N += (w.comp - this.sag - t.travel) * this.k * 6;
      if (t.antiRoll) { const o = this.wheels.find(a => a.front === w.front && a.side === -w.side); if (o) N += t.antiRoll * this.k * (clamp(w.comp, 0, 0.4) - clamp(o.comp, 0, 0.4)); }
      N = clamp(N, 0, this.per * G * 5.5); w.load = N;
      const surf = w.surface = this.ground.surfaceAt(w.px, w.pz, w.pyy + 0.5); if (w.front) this.surface = surf;
      let mu = (GRIP[surf] ?? 0.7) * t.grip * (surf === 'tar' ? 1 : t.offroad) * (w.front ? t.front || 1 : t.rear);
      // Wheel axes in the contact plane.
      const s = w.front ? this.steer : 0; fwd.set(Math.sin(s), 0, Math.cos(s)).applyQuaternion(this.quat); fwd.addScaledVector(w.n, -fwd.dot(w.n)).normalize(); side.copy(w.n).cross(fwd);
      const vl = v.dot(fwd), vs = v.dot(side), hand = inp.hand && !w.front ? 1 : 0;
      const alpha = Math.atan2(vs, Math.abs(vl) + 2), lim2 = this.per / dt * 0.4;
      let fy = -N * mu * (hand ? t.handGrip || 0.5 : 1) * Math.sin(1.45 * Math.atan(7.5 * alpha)); fy = clamp(fy, -Math.abs(vs) * lim2, Math.abs(vs) * lim2);
      let fx = pull * (w.front ? t.drive[0] : t.drive[1]) / (this.wheels.length / 2) - Math.sign(vl) * Math.min(Math.abs(vl) * lim2, N * (ROLLING[surf] ?? 0.03) + (thr ? 0 : N * 0.03));
      const b = Math.max(brk * t.brake * (w.front ? 1.12 : 0.88), hand * (t.handGrip ? 0.45 : 0.75), !thr && !this.driven ? 0.6 : 0, !thr && sp < 0.6 ? 0.5 : 0) * N * Math.min(1, mu + 0.1);
      if (b) fx -= Math.sign(vl) * Math.min(Math.abs(vl) * lim2, b);
      const cap = mu * N, mag = Math.hypot(fx, fy); w.slip = clamp((mag / (cap || 1) - 0.85) * 2, 0, 1) * smooth(0.5, 4, Math.abs(vs) + (mag > cap ? 3 : 0)); if (hand && sp > 3) w.slip = 1; if (mag > cap) { const k = cap / mag * 0.95; fx *= k; fy *= k; }
      slipMax = Math.max(slipMax, w.slip); latSum += fy;
      // Lateral force acts nearer the centre of mass (roll centre), which keeps the jeep on its wheels.
      Fx.addScaledVector(w.n, N).addScaledVector(fwd, fx).addScaledVector(side, fy);
      Tq.add(T.copy(r).cross(tmp.copy(w.n).multiplyScalar(N).addScaledVector(fwd, fx)));
      Tq.add(T.copy(r).addScaledVector(u0, t.cg * t.rollCentre).cross(tmp.copy(side).multiplyScalar(fy)));
    }
    this.slip = damp(this.slip, slipMax, 10, dt); this.latAcc = latSum / t.mass; this.airTime = contacts ? 0 : this.airTime + dt;
    // Air and water drag, buoyancy.
    const V = this.vel.length(); Fx.addScaledVector(this.vel, -t.cd * V);
    if (this.depth > 0.25) { const d = Math.min(1.6, this.depth - 0.2); Fx.addScaledVector(this.vel, -t.mass * d * (0.35 + V * 0.12)); if (this.depth > 0.9) Fx.y += t.mass * G * Math.min(0.75, (this.depth - 0.9) * 0.6); }
    // Belly, bumpers and roof.
    const L = this.spec.halfLength * 0.94, Wd = this.spec.halfWidth * 0.9, flip = u0.y < 0.55;
    for (let i = 0; i < (flip ? 8 : 4); i++) {
      tmp.set(i & 1 ? Wd : -Wd, i < 4 ? (this.kind === 'jeep' ? 0.36 : 0.3) : this.spec.height * 0.95, i & 2 ? L : -L).sub(this.cg).applyQuaternion(this.quat); pt.copy(tmp).add(this.pos);
      const pen = this.ground.heightAt(pt.x, pt.z, pt.y + 0.6) - pt.y; if (pen <= 0) continue;
      r.copy(tmp); v.copy(this.ang).cross(r).add(this.vel); const N = clamp(pen * this.k * 2.2 - v.y * this.c * 1.4, 0, this.per * G * 7);
      tmp.set(clamp(-v.x * this.per * 6, -N * 0.5, N * 0.5), N, clamp(-v.z * this.per * 6, -N * 0.5, N * 0.5)); Fx.add(tmp); Tq.add(T.copy(r).cross(tmp)); contacts++;
    }
    // The rider catches a slide: past a small angle the tail is pulled back in line.
    if (t.catch && contacts && sp > 3) { const slide = Math.atan2(this.vel.dot(side.set(1, 0, 0).applyQuaternion(this.quat)), sp), over = Math.sign(slide) * Math.max(0, Math.abs(slide) - 0.24); Tq.addScaledVector(u0, this.I.y * t.catch * (over * 9 - (over ? this.ang.dot(u0) * 0.6 : 0))); }
    // The rider holds the line the bars ask for: no extra swing going in, and it stops turning when the key is released.
    if (t.yawHold && contacts && !inp.hand && sp > 1) Tq.addScaledVector(u0, -this.I.y * t.yawHold * (this.ang.dot(u0) - clamp(vf * Math.tan(this.steer) / this.spec.wheelbase, -2.2, 2.2)));
    // Roll control: balances the bike, and gently levels anything in the air.
    side.set(1, 0, 0).applyQuaternion(this.quat);
    if (this.kind === 'bike') { const roll = Math.asin(clamp(side.y, -1, 1)), rr = this.ang.dot(f0), w = u0.y < 0 ? 6 : 15; Tq.addScaledVector(f0, -this.I.z * (w * w * roll + 2 * w * rr)); }
    if (this.airTime > 0.05) { T.copy(u0).cross(tmp.set(0, 1, 0)); Tq.addScaledVector(T, this.I.x * (this.kind === 'bike' ? 9 : 5)); Tq.addScaledVector(this.ang, -this.I.x * 1.6); }
    // Integrate.
    this.vel.addScaledVector(Fx, dt / t.mass); T.copy(Tq).applyQuaternion(iq); T.x /= this.I.x; T.y /= this.I.y; T.z /= this.I.z; this.ang.addScaledVector(T.applyQuaternion(this.quat), dt); this.ang.multiplyScalar(Math.exp(-0.35 * dt));
    const as = this.ang.length(); if (as > 5) this.ang.multiplyScalar(5 / as); if (this.vel.length() > 62) this.vel.setLength(62);
    this.pos.addScaledVector(this.vel, dt);
    if (as > 1e-6) { q.setFromAxisAngle(tmp.copy(this.ang).normalize(), Math.min(as, 5) * dt); this.quat.premultiply(q).normalize(); }
    this.yawRate = this.ang.y; const ml = t.maxLean || 0.44; this.lean = damp(this.lean, ml * Math.tanh(Math.atan(-sp * this.ang.y / G) / 0.62), 6, dt); // eases towards the limit, so a skid never lays the bike flat
    this._collide();
    this.pos.x = clamp(this.pos.x, -985, 985); this.pos.z = clamp(this.pos.z, -985, 985);
    // Never sink through the terrain.
    const gh = this.ground.heightAt(this.pos.x, this.pos.z, this.pos.y); if (this.pos.y < gh + 0.1) { this.pos.y = gh + 0.1; if (this.vel.y < 0) this.vel.y = 0; }
    this.flipped = u0.y < 0.4 && V < 3 ? this.flipped + dt : 0;
    if (!Number.isFinite(this.pos.x + this.pos.y + this.pos.z + this.quat.x + this.quat.w + this.vel.x + this.ang.x)) { this.nan = (this.nan || 0) + 1; if (this._good) { this.pos.copy(this._good.p); this.quat.copy(this._good.q); } else { this.pos.copy(this.prevPos); this.quat.copy(this.prevQuat); } this.vel.set(0, 0, 0); this.ang.set(0, 0, 0); }
    else if (contacts && u0.y > 0.8) { this._good ??= { p: new THREE.Vector3(), q: new THREE.Quaternion() }; this._good.p.copy(this.pos); this._good.q.copy(this.quat); }
    if (!this.driven && !thr && !brk && V < 0.12 && as < 0.06 && contacts >= this.wheels.length) { this._still = (this._still || 0) + dt; if (this._still > 0.7) { this.asleep = true; this.vel.set(0, 0, 0); this.ang.set(0, 0, 0); } } else this._still = 0;
  }
  circles() { // world circles used for contacts with trees, walls, animals and other vehicles
    return this.radii.map(c => { tmp.set(0, 0, c.z).applyQuaternion(this.quat); return { x: this.pos.x + tmp.x, z: this.pos.z + tmp.z, r: c.r }; });
  }
  push(nx, nz, depth, px, pz, bounce = 0.12, fric = 0.18) { // separate and remove closing velocity at a contact point
    this.pos.x += nx * depth; this.pos.z += nz * depth; const rx = px - this.pos.x, rz = pz - this.pos.z;
    const vx = this.vel.x + this.ang.y * rz, vz = this.vel.z - this.ang.y * rx, vn = vx * nx + vz * nz; if (vn >= 0) return 0;
    const rn = rz * nx - rx * nz, m = 1 / (1 / this.tune.mass + rn * rn / this.I.y), j = -(1 + bounce) * vn * m, tx = -nz, tz = nx, vt = vx * tx + vz * tz, jt = clamp(-vt * m * 0.6, -j * fric, j * fric);
    const jx = nx * j + tx * jt, jz = nz * j + tz * jt; this.vel.x += jx / this.tune.mass; this.vel.z += jz / this.tune.mass; this.ang.y += (rz * jx - rx * jz) / this.I.y; this.asleep = false; return -vn;
  }
  _collide() {
    const y = this.pos.y - this.cg.y + 0.45;
    for (const c of this.circles()) {
      const p = { x: c.x, z: c.z }, hit = this.colliders.resolve(p, c.r, y, this.spec.height * 0.6); if (!hit) continue;
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d < 1e-5) continue;
      const nx = dx / d, nz = dz / d, s = this.push(nx, nz, Math.min(d, 0.6), c.x - nx * c.r, c.z - nz * c.r); if (s > this.impact) this.impact = s;
    }
  }
}
