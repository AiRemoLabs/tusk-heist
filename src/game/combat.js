// Hitscan shots, thrown flares and firecrackers, and the shared list of light cones.
import * as THREE from 'three';
import { clamp, dist } from './util.js';

const o = new THREE.Vector3(), d = new THREE.Vector3(), hitP = new THREE.Vector3(), mz = new THREE.Vector3(), tmp = new THREE.Vector3();
const raySphere = (o, d, x, y, z, r) => { const ox = o.x - x, oy = o.y - y, oz = o.z - z, b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r; if (c < 0) return 0; const q = b * b - c; if (q < 0) return Infinity; const t = -b - Math.sqrt(q); return t > 0 ? t : Infinity; };
export class Combat {
  constructor(G) {
    this.G = G; this.thrown = []; const scene = G.ctx.scene;
    this.flareGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.24, 8).rotateZ(Math.PI / 2); this.flareMat = new THREE.MeshStandardMaterial({ color: 0x661008, emissive: 0xff3a18, emissiveIntensity: 14 }); this.crackMat = new THREE.MeshStandardMaterial({ color: 0x8a2018, roughness: 0.8 });
    this.lights = [0, 1].map(() => { const l = new THREE.PointLight(0xff5a30, 0, 34, 2); scene.add(l); return l; }); this.flash = new THREE.PointLight(0xffc070, 0, 16, 2); scene.add(this.flash);
  }
  // Casts one bullet. Returns what it met.
  trace(o, d, max, by) {
    const { G } = this, wide = by === G.player ? 0.07 : 0; let best = Math.min(G.ctx.colliders.raycast(o, d, max), G.ground.rayTerrain(o, d, max)), what = best < max ? 'world' : null, ref = null, head = false;
    for (const n of G.people.list) { if (n === by || n.down || n.seated) continue; const y = n.pos.y, c = n.crouch || n.surrendered, t1 = raySphere(o, d, n.pos.x, y + (c ? 0.55 : 0.95), n.pos.z, 0.42 + wide), t2 = raySphere(o, d, n.pos.x, y + (c ? 1.08 : 1.62), n.pos.z, 0.17 + wide), t3 = raySphere(o, d, n.pos.x, y + 0.4, n.pos.z, 0.3), t = Math.min(t1, t2, t3); if (t < best) { best = t; what = 'person'; ref = n; head = t2 < t1; } }
    for (const e of G.herd.all) { if (e.dead) continue; for (const k of [-0.35, 0.1, 0.55]) { const t = raySphere(o, d, e.pos.x + Math.sin(e.heading) * e.h * k, e.pos.y + e.h * 0.62, e.pos.z + Math.cos(e.heading) * e.h * k, e.h * 0.32); if (t < best) { best = t; what = 'elephant'; ref = e; } } }
    for (const v of G.vehicles.list) { if (by === v.driver || (by === G.player && v === G.player.vehicle)) continue; for (const c of v.body.circles()) { const t = raySphere(o, d, c.x, v.body.pos.y + 0.15, c.z, c.r * 0.95); if (t < best) { best = t; what = 'vehicle'; ref = v; } } if (v.driver && raySphere(o, d, v.body.pos.x, v.body.pos.y + 1, v.body.pos.z, 0.5) < best) { best = raySphere(o, d, v.body.pos.x, v.body.pos.y + 1, v.body.pos.z, 0.5); what = 'vehicle'; ref = v; } }
    if (by !== G.player && !G.player.dead) { const p = G.player, w = p.where, t = p.vehicle && p.vehicle.kind === 'jeep' ? Infinity : Math.min(raySphere(o, d, w.x, w.y + (p.vehicle ? 1.2 : p.crouch ? 0.55 : 0.95), w.z, 0.4), p.crouch ? Infinity : raySphere(o, d, w.x, w.y + 1.6, w.z, 0.17)); if (t < best) { best = t; what = 'player'; ref = p; } }
    return { t: best, what, ref, head };
  }
  shot(from, dir, { by, damage, elephant = 10, muzzle, range = 200, quiet, sure }) {
    const { G } = this, h = sure || this.trace(from, dir, range, by); hitP.copy(from).addScaledVector(dir, h.t); if (muzzle && muzzle.parent) muzzle.getWorldPosition(mz); else mz.copy(from); if (mz.distanceTo(from) > 3) mz.copy(from);
    G.fx.tracer(mz, hitP); G.fx.muzzle(mz, dir); this.flash.position.copy(mz); this.flash.intensity = 16; G.audio.gunshot(mz, by === G.player && by.vehicle ? 0.7 : 1); G.noise(from.x, from.z, 130, 'shot', 0.25, by === G.player ? null : by);
    if (h.what === 'world') G.fx.impact(hitP, dir, G.ground.surfaceAt(hitP.x, hitP.z)); else if (h.what === 'person') { G.fx.dust(hitP.x, hitP.y, hitP.z, 0.35, 2); if (by === G.player) { G.people.hurt(h.ref, damage * (h.head ? 2.6 : 1), by, dir); G.hud.hit(h.ref.down); } } else if (h.what === 'elephant') G.herd.hurt(h.ref, by === G.player ? 9 : elephant, by === G.player ? G.player : by); else if (h.what === 'vehicle') { G.fx.sparks(hitP, dir); G.audio.ricochet(hitP); if (by === G.player) { G.vehicles.damage(h.ref, damage * 0.12, 'shot'); G.hud.hit(false); } else if (h.ref === G.player.vehicle && Math.random() < 0.3) G.player.hurt(damage * 0.6, from, 'shot'); } else if (h.what === 'player') { const onBike = G.player.vehicle?.kind === 'bike'; G.player.hurt(damage, from, 'shot'); if (onBike && Math.random() < 0.35) G.vehicles.throwRider(from); }
    if (by !== G.player && h.what !== 'player' && !quiet) { const w = G.player.where, tx = w.x - from.x, tz = w.z - from.z, along = tx * dir.x + tz * dir.z; if (along > 4 && Math.hypot(tx - dir.x * along, tz - dir.z * along) < 1.8) G.audio.whizz(); } return h;
  }
  // The gunman the camera points at, if any: { ref, head, t }. The aiming ring turns red for him, and playerFire hits the same one, so a red ring never misses.
  target() {
    const { G } = this, c = G.ctx.camera, p = G.player; d.set(0, 0, -1).applyQuaternion(c.quaternion); o.copy(c.position).addScaledVector(d, Math.min(p.vehicle ? 3.6 : 1.6 + G.cam.dist * 0.4, G.cam.dist + 0.3)); const h = this.trace(o, d, p.gun.range, p); return h.what === 'person' && h.ref.hostile && !h.ref.surrendered ? { ref: h.ref, head: h.head, t: h.t, x: o.x + d.x * h.t, y: o.y + d.y * h.t, z: o.z + d.z * h.t } : null;
  }
  playerFire(w, aimed) {
    const { G } = this, c = G.ctx.camera, p = G.player, shown = G.hud.foe, now = this.target() || (shown && G.time - G.hud.foeAt < 0.15 && !shown.ref.down && !shown.ref.surrendered ? shown : null); // what the ring showed a moment ago counts too
    if (now) { p.chest(o); if (!p.vehicle) o.y += 0.15; tmp.set(now.x, now.y, now.z).sub(o); const t = tmp.length(); tmp.normalize(); p.actor.set({ fire: true }); G.cam.kick += w.kick; G.cam.addShake(0.12); G.stats.shots++; this.shot(o.clone(), tmp.clone(), { by: p, damage: Math.max(w.damage, now.ref.maxHealth / 4), muzzle: p.actor.muzzle, range: w.range, sure: { t, what: 'person', ref: now.ref, head: now.head } }); return; }
    d.set(0, 0, -1).applyQuaternion(c.quaternion); // aim from the camera, then shoot from the officer's chest to that point
    const skip = p.vehicle ? 3.6 : 1.6 + G.cam.dist * 0.4; o.copy(c.position).addScaledVector(d, Math.min(skip, G.cam.dist + 0.3)); const t = this.trace(o, d, w.range, p).t; hitP.copy(o).addScaledVector(d, t);
    const s = aimed ? w.aimSpread : w.spread; p.chest(o); if (!p.vehicle) o.y += 0.15; o.addScaledVector(d, 0.3); tmp.copy(hitP).sub(o).normalize(); if (tmp.dot(d) < 0.5) tmp.copy(d); const g = () => (Math.random() + Math.random() - 1) * s; tmp.x += g(); tmp.y += g(); tmp.z += g(); tmp.normalize(); p.actor.set({ fire: true }); G.cam.kick += w.kick; G.cam.addShake(0.12); G.stats.shots++;
    this.shot(o.clone(), tmp.clone(), { by: p, damage: w.damage, muzzle: p.actor.muzzle, range: w.range });
  }
  throwItem(kind) {
    const { G } = this, p = G.player; if (kind === 'flare' ? p.flares <= 0 : p.crackers <= 0) { G.hud.toast(kind === 'flare' ? 'No flares left' : 'No firecrackers left'); return; } kind === 'flare' ? p.flares-- : p.crackers--;
    const y = G.cam.yaw, up = clamp(G.cam.pitch + 0.42, 0.1, 1.2), v = 13, m = new THREE.Mesh(this.flareGeo, kind === 'flare' ? this.flareMat : this.crackMat); m.layers.set(1); p.chest(m.position); G.ctx.scene.add(m); const b = p.vehicle?.body.vel;
    this.thrown.push({ kind, m, vx: Math.sin(y) * Math.cos(up) * v + (b?.x || 0), vy: Math.sin(up) * v, vz: Math.cos(y) * Math.cos(up) * v + (b?.z || 0), t: 0, life: kind === 'flare' ? 16 : 1.5, pops: 0 }); G.audio.whoosh(); G.emit('throw', { kind });
  }
  update(dt) {
    const { G } = this; this.flash.intensity *= Math.exp(-30 * dt); let li = 0; for (const l of this.lights) l.intensity = 0;
    for (const f of this.thrown) {
      f.t += dt; const p = f.m.position; if (!f.rest) { f.vy -= 9.81 * dt; p.x += f.vx * dt; p.y += f.vy * dt; p.z += f.vz * dt; f.m.rotation.x += 9 * dt; f.m.rotation.y += 5 * dt; const g = Math.max(G.ground.heightAt(p.x, p.z, p.y + 0.3), -0.05) + 0.04; if (p.y < g) { p.y = g; f.vy *= -0.3; f.vx *= 0.5; f.vz *= 0.5; if (Math.abs(f.vy) < 0.8) f.rest = true; } G.ctx.colliders.resolve(p, 0.1, p.y, 0.1); }
      if (f.kind === 'flare') { const wet = p.y < 0.05 && G.ground.depthAt(p.x, p.z) > 0.15; if (wet) f.life = Math.min(f.life, f.t + 0.4); if (li < 2 && f.t > 0.25) { const l = this.lights[li++]; l.position.set(p.x, p.y + 0.5, p.z); l.intensity = 46 * (0.8 + 0.3 * Math.sin(f.t * 41) * Math.sin(f.t * 23)); } if (f.t > 0.25) { G.noise(p.x, p.z, 52, 'flare', 0.12); if (Math.random() < dt * 34) G.fx.smoke(p.x, p.y + 0.2, p.z, 1.1, 0xc06a50); if (Math.random() < dt * 40) G.fx.spark(p.x, p.y + 0.08, p.z); } }
      else if (f.t > 0.7 && f.pops < 6 && f.t > 0.7 + f.pops * 0.13) { f.pops++; G.audio.cracker(p); G.noise(p.x, p.z, 72, 'cracker', 0.35); this.flash.position.copy(p).y += 0.3; this.flash.intensity = 40; G.fx.smoke(p.x, p.y + 0.2, p.z, 0.8); for (let i = 0; i < 5; i++) G.fx.spark(p.x, p.y + 0.1, p.z); }
    }
    this.thrown = this.thrown.filter(f => { if (f.t < f.life) return true; f.m.removeFromParent(); return false; });
  }
  clear() { for (const f of this.thrown) f.m.removeFromParent(); this.thrown = []; }
}
