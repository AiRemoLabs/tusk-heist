// Swimming. Starts by itself where the water is too deep to stand and ends where the feet find the bottom.
// Same keys as walking; with Shift, S goes down and W comes up. Under water the officer has to come up for air.
import * as THREE from 'three';
import { clamp, damp, dampAngle, wrap } from './util.js';
const MOUTH = new THREE.Vector3();
const DEEP = 0.95, STAND = 0.78, FLOAT = 0.10, AIR = 45;
export class Swim {
  constructor(p, G) { this.p = p; this.G = G; this.air = AIR; this.pitch = this.prone = 0; this.stroke = 0; this.vy = 0; }
  get under() { return this.p.swimming && this.p.pos.y < -0.55; }
  enter() {
    const { p, G } = this; p.swimming = true; this.kept = p.item; if (p.reloading > 0) p.cancelReload(); p.item = 'empty'; p.light = false; p.crouch = false; p.cancel(); this.vy = Math.min(0, p.vy) * 0.35; p.vy = 0; p.pos.y = Math.min(-FLOAT, p.pos.y + 0.95); this.prone = 0.5; G.cam.y = null;
    if (this.vy < -0.8) { G.world.water.splash(p.pos.x, p.pos.z, 1.6, 0, 0); G.audio.splash(null, 1); }
    if (!this.told) { this.told = true; G.hud.toast('Shift + S dives, Shift + W comes up', 4); }
  }
  leave() { const { p, G } = this; if (!p.swimming) return; p.swimming = false; p.item = this.kept || 'rifle'; p.air = null; this.pitch = this.prone = 0; p.actor.set({ swim: null }); p.actor.root.rotation.x = 0; G.cam.y = null; }
  // Returns true while the officer swims; the walking code is skipped then.
  update(dt, free) {
    const { p, G } = this, { input, cam, ground, colliders, audio } = G, w = G.world.water; let depth = ground.depthAt(p.pos.x, p.pos.z, p.pos.y);
    if (!p.swimming) { if (depth < DEEP || p.pos.y > 0.1 || G.cut.active) { this.air = Math.min(AIR, this.air + dt * 12); return false; } this.enter(); }
    const mx = free ? input.axis('KeyA', 'KeyD') : 0, mz = free ? input.axis('KeyS', 'KeyW') : 0, shift = free && input.down('ShiftLeft'), rise = shift ? mz : 0, top = -FLOAT, fast = G.settings.costume === 'swim' ? 1.25 : 1;
    p.turn = damp(p.turn || 0, -mx * 1.8, mx ? 6 : 9, dt); if (Math.abs(p.turn) < 0.02) p.turn = 0; cam.yaw = wrap(cam.yaw + p.turn * dt); p.heading = dampAngle(p.heading, cam.yaw, 7, dt);
    // W swims ahead, S gently backwards; with Shift the body tilts down or up and swims that way.
    const under = p.pos.y < -0.55, ahead = shift ? (mz > 0 && !under ? 2.5 : mz ? 1.0 : 0) : mz > 0 ? (under ? 1.7 : 1.9) : mz < 0 ? -0.7 : 0, sp = ahead * fast, up = rise > 0 ? 1.35 * fast : rise < 0 ? -1.25 * fast : 0;
    p.vel.x = damp(p.vel.x, Math.sin(p.heading) * sp, 2.6, dt); p.vel.z = damp(p.vel.z, Math.cos(p.heading) * sp, 2.6, dt); this.vy = damp(this.vy, up || (p.pos.y > -0.95 ? 0.5 : 0.04), 3.2, dt);
    const ox = p.pos.x, oz = p.pos.z; p.pos.x += p.vel.x * dt; p.pos.z += p.vel.z * dt; colliders.resolve(p.pos, p.radius, p.pos.y, 0.5); p.pos.x = clamp(p.pos.x, -980, 980); p.pos.z = clamp(p.pos.z, -980, 980);
    let bed = ground.heightAt(p.pos.x, p.pos.z, p.pos.y); if (bed > 0.1) { p.pos.x = ox; p.pos.z = oz; p.vel.x *= 0.2; p.vel.z *= 0.2; bed = ground.heightAt(ox, oz, p.pos.y); } depth = Math.max(0, -bed);
    if (depth < STAND) { p.pos.y = bed; this.leave(); return false; }
    const was = p.pos.y; p.pos.y += this.vy * dt; const low = Math.min(top, bed + 0.42); if (p.pos.y < low) { p.pos.y = damp(p.pos.y, low, 12, dt); this.vy = Math.max(0, this.vy); } if (p.pos.y > top) { p.pos.y = top; this.vy = Math.min(0, this.vy); }
    p.speed = Math.hypot(p.vel.x, p.vel.z); p.wet = 1; p.wetY = 1.9; p.inWater = true; p.grounded = false;
    // Air
    if (p.pos.y < -0.35) { this.air -= dt; if (this.air <= 0 && !p.dead) { p.hurt(9 * dt, null, 'water'); if (!this.warned) { this.warned = true; G.hud.toast('Out of breath. Shift + W to come up', 3); } } } else { if (was < -0.35 && this.air < AIR - 3) audio.splash(null, 0.5); this.air = Math.min(AIR, this.air + dt * 14); this.warned = false; }
    p.air = this.air < AIR - 0.5 ? { label: 'Breath', t: Math.max(0, this.air), time: AIR } : null;
    if (p.pos.y < -0.5) { this.puff = (this.puff ?? 0.5) - dt; if (this.puff <= 0) { this.puff = 1.6 + Math.random() * 1.6; p.actor.head.getWorldPosition(MOUTH); w.aqua?.bubble(MOUTH.x, MOUTH.y, MOUTH.z); audio.bubbles(); } }
    // Pose and what the water does
    const go = clamp(Math.max(p.speed * Math.sign(ahead || 1) / 1.2, Math.abs(this.vy) / 1.2), 0, 1); this.prone = damp(this.prone, p.pos.y < -0.4 ? 1 : Math.max(go, 0.88), 3.2, dt); this.pitch = damp(this.pitch, clamp(Math.atan2(this.vy, Math.max(0.35, p.speed)), -1.15, 1.15) * go, 4, dt); this.stroke += dt * (0.42 + 0.5 * go * (p.speed > 2.2 ? 1.35 : 1));
    p.actor.root.rotation.set(0, p.heading, 0); p.actor.set({ speed: 0, aim: false, crouch: false, weapon: null, seated: null, reload: 0, wet: 1, wetY: 1.9, swim: { prone: this.prone, pitch: this.pitch, t: this.stroke, under: p.pos.y < -0.4 } });
    this.ring = (this.ring || 0) - dt; if (p.pos.y > -0.45 && this.ring <= 0) { const k = p.speed > 0.5; this.ring = k ? 0.5 : 1.1; const s = Math.sin(p.heading), c = Math.cos(p.heading), d = this.side = -(this.side || 1); if (k) { w.splash(p.pos.x + s * 0.55 + c * 0.25 * d, p.pos.z + c * 0.55 - s * 0.25 * d, 0.24 * p.speed / 2, p.vel.x * 0.3, p.vel.z * 0.3); audio.splash(null, 0.22); } else w.ripple(p.pos.x, p.pos.z, 0.4, 0.005); }
    return true;
  }
}
