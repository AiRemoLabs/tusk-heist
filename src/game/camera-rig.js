// Third-person camera: shoulder view on foot, chase view in vehicles, with collision.
import * as THREE from 'three';
import { clamp, damp, wrap } from './util.js';
const pivot = new THREE.Vector3(), want = new THREE.Vector3(), dir = new THREE.Vector3(), look = new THREE.Vector3(), right = new THREE.Vector3(), base = new THREE.Vector3(), LENS = 0.24;
export class CameraRig {
  constructor(G) { this.G = G; this.cam = G.ctx.camera; this.yaw = 0; this.pitch = -0.08; this.dist = 2.9; this.fov = 60; this.idle = 9; this.shake = 0; this.kick = 0; this.side = 1; this.y = null; this.blend = 0; this.aimK = 0; this.off = new THREE.Vector3(); this.t = 0; this.pv = new THREE.Vector3(); this.swing = this.rise = this.airTime = this.fall = 0; this.riding = null; }
  snap(h) { this.yaw = h; this.pitch = this.first ? this.G.views.rest(this.G.player.vehicle?.kind) : -0.08; this.y = null; this.swing = this.shake = 0; this.len = undefined; this.dist = this.G.player?.vehicle ? 6.6 : 2.9; this.idle = 9; this.G.pipeline?.skipMotionBlur?.(); }
  addShake(v) { this.shake = Math.min(1, this.shake + v); }
  // Shortens the camera arm when something solid is in the way.
  arm(o, d, max, vehicle) {
    const { colliders, ground } = this.G; let ok = max;
    for (let t = 0.5; t <= max + 0.01; t += 0.35) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; let bad = y < ground.heightAt(x, z, y + 0.4) + 0.28 || (!this.dive && y < 0.35 && ground.depthAt(x, z, y) > 0);
      if (!bad) colliders.query(x, z, 0.3, c => {
        if (this.G.player.seat?.inside && c.tag === 'building') return; // at a table in a shop
        if (bad || y < c.y0 - 0.1 || y > c.y1 + 0.2) return; const tree = c.tag === 'tree'; if (tree && (vehicle || (c.r < 0.2 && t < max - 0.5))) return;
        if (!c.box) bad = Math.hypot(x - c.x, z - c.z) < c.r + 0.25; else { const dx = x - c.x, dz = z - c.z; bad = Math.abs(dx * c.c - dz * c.sn) < c.hx + 0.28 && Math.abs(dx * c.sn + dz * c.c) < c.hz + 0.28; }
      });
      if (bad) { ok = Math.max(0.35, t - 0.4); break; }
    }
    return ok;
  }
  // Framing, springs and timings follow the camera of the first Tusk Heist version (src/player/camera.ts there).
  update(dt) {
    const { G } = this, { input, player: p, settings } = G, v = p.vehicle, mx = input.dx, my = input.dy, ease = r => 1 - Math.exp(-r * dt), mixTo = (a, b, r) => a + (b - a) * ease(r); this.t += dt;
    const sens = 0.0021 * settings.sens * (p.aim ? 0.55 : 1);
    if (!G.cut.active && !G.menuOpen) { this.yaw = wrap(this.yaw - mx * sens); this.pitch = clamp(this.pitch - my * sens * (settings.invertY ? -1 : 1), -1.15, 0.95); }
    this.idle = mx || my || p.aim ? 0 : this.idle + dt; this.kick = damp(this.kick, 0, 9, dt); this.shake = Math.max(0, this.shake - dt * 2.4); this.aimK = damp(this.aimK, p.aim ? 1 : 0, 9, dt);
    if (v !== this.riding) { this.riding = v; this.swing = this.rise = this.airTime = this.fall = 0; this.y = null; }
    if (G.views?.eyes(dt)) return; // through the officer's own eyes, or from the bonnet: see views.js
    let dist, side, fov;
    if (v) {
      this.dive = false; const b = v.body, jeep = v.kind === 'jeep', rp = v.root.position, s = clamp(Math.abs(b.speed) / 24, 0, 1); base.set(rp.x, rp.y + (jeep ? 2.765 : 1.97), rp.z);
      // Swings back behind the vehicle once the player stops looking around.
      if (this.idle > 1.1 && Math.abs(b.speed) > 1.5) {
        const to = b.heading + (b.speed < -1.5 ? Math.PI : 0), off = wrap(to - this.yaw);
        // Lazy follow: small steering moves barely turn the view, longer turns bring it round slowly, and it hurries only when left far behind.
        const far = Math.abs(off), soft = Math.sign(off) * Math.max(0, far - 0.14), most = 0.45 + Math.max(0, far - 0.55) * 1.5;
        this.swing = mixTo(this.swing, clamp(soft * (jeep ? 1.1 : 1.25), -most, most), 5); this.yaw = wrap(this.yaw + this.swing * dt);
        this.pitch = mixTo(this.pitch, jeep ? -0.2 : -0.13, 2.6);
      } else this.swing = 0;
      this.landing(b, dt);
      dist = (jeep ? 6.6 : 4.2) + s * 0.6; side = 0; fov = 49.3 + s * 11.5;
      if (this.aimK > 0.01) { dist += (3.2 - dist) * this.aimK; side = 0.9 * this.aimK; fov += (46 - fov) * this.aimK; } // shooting from the vehicle, which the first version did not have
    } else {
      this.follow(p, dt); this.ph = mixTo(this.ph ?? 1.56, p.seat ? 0.8 : p.inBush && p.crouch ? 2.15 : p.crouch ? 1.08 : 1.56, 9); base.set(p.pos.x, p.pos.y + this.ph, p.pos.z);
      if (p.swimming) { const u = p.pos.y < (this.dive ? -0.75 : -1.0); if (u !== !!this.dive) { this.dive = u; G.pipeline?.skipMotionBlur?.(); } base.y = p.pos.y + (u ? 0.45 : 0.75); } else this.dive = false;
      const a = p.aim ? 1 : 0; dist = p.swimming ? 3.3 : 2.9 - 1.45 * a; side = 0.5 + 0.02 * a; fov = 49.3 - 14.9 * a;
    }
    if (G.views) ({ dist, side, fov } = G.views.frameFor(p, v, dist, side, fov, base, this.aimK));
    if (this.y === null || this.pv.distanceTo(base) > 12) { this.pv.copy(base); this.rise = 0; }
    else { const y = this.pv.y; this.pv.lerp(base, ease(v ? 10 : 22)); if (v) this.pv.y = this.spring(y, base.y, dt); }
    this.y = this.pv.y; this.fov = mixTo(this.fov, fov, 8); this.len = mixTo(this.len ?? dist, dist, 9);
    const yaw = this.yaw; right.set(-Math.cos(yaw), 0, Math.sin(yaw));
    // Keep the shoulder out of walls: move in behind the head when something is right beside it.
    const room = side > 0.05 ? Math.min(side, Math.max(0, this.arm(this.pv, right, side + LENS, !!v) - LENS + 0.02)) : 0; this.sideLen = mixTo(this.sideLen ?? side, room, 9);
    pivot.copy(this.pv).addScaledVector(right, this.sideLen); this.place(pivot, this.len, !!v, dt, yaw);
  }
  // Turns the view toward where the officer walks, so the keyboard alone can steer. The mouse takes over at once.
  follow(p, dt) {
    if (p.aim || p.point || p.fireHold > 0 || this.idle < 0.6 || p.turn) { this.swing = 0; return; }
    const sp = Math.hypot(p.vel.x, p.vel.z), off = Math.atan2(p.vel.x, p.vel.z) - this.yaw, want = sp < 0.3 ? 0 : Math.sin(off) * clamp(1 + Math.cos(off), 0, 1) * clamp(sp / 2, 0, 1) * 1.6;
    this.swing += (want - this.swing) * (1 - Math.exp(-5 * dt)); this.yaw = wrap(this.yaw + this.swing * dt);
  }
  // Soft vertical spring, so ruts are felt as weight rather than copied to the screen.
  spring(y, to, dt) { const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n; for (let i = 0; i < n; i++) { this.rise += ((to - y) * 90 - this.rise * 17) * h; y += this.rise * h; } return clamp(y, to - 0.45, to + 0.45); }
  // Shakes when the wheels come down hard after leaving the ground.
  landing(b, dt) { if (!b.wheels.some(w => w.contact)) { this.airTime += dt; this.fall = Math.max(this.fall, -b.vel.y); return; } if (this.airTime > 0.12 && this.fall > 2) this.addShake(clamp((this.fall - 1) / 8, 0.2, 0.7)); this.airTime = this.fall = 0; }
  place(o, len, vehicle, dt, yaw) {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch + this.kick); dir.set(Math.sin(yaw) * cp, sp, Math.cos(yaw) * cp).normalize(); this.dir = (this.dir || new THREE.Vector3()).copy(dir); want.copy(dir).negate();
    const max = this.arm(o, want, len, vehicle); this.dist = max < this.dist ? max : damp(this.dist, max, 6, dt);
    const c = this.cam; c.position.copy(o).addScaledVector(want, this.dist);
    // A wall behind the officer shortens the arm; lift the camera so it does not sit inside him.
    if (!vehicle && !this.G.player.aim && this.dist < 1.35) c.position.y += (1.35 - this.dist) * 0.72;
    if (this.dive) c.position.y = Math.min(c.position.y, -0.32); else if (this.G.player.swimming) c.position.y = Math.max(c.position.y, 0.35);
    const gy = this.G.ground.heightAt(c.position.x, c.position.z, c.position.y + 0.5) + 0.35; if (c.position.y < gy) c.position.y = gy;
    look.copy(c.position).add(dir); c.up.set(0, 1, 0); c.lookAt(look); this.applyShake(c); if (Math.abs(c.fov - this.fov) > 0.01) { c.fov = this.fov; c.updateProjectionMatrix(); } c.updateMatrixWorld();
  }
  applyShake(c) { if (this.shake <= 0.001) return; const s = this.shake * this.shake * 0.05 + this.shake * 0.004, t = this.t * 31; c.rotateX(Math.sin(t * 1.1) * s); c.rotateY(Math.sin(t * 1.37 + 2) * s); c.rotateZ(Math.sin(t * 0.9 + 4) * s * 0.7); }
}
