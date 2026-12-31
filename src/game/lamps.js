// One shared spotlight: the officer's flashlight, or the headlights of the vehicle being driven.
// The light count never changes, so materials are not recompiled during play.
import * as THREE from 'three';
const T = new THREE.Vector3(), D = new THREE.Vector3();
export class Lamps {
  constructor(G) { this.G = G; this.dir = new THREE.Vector3(0, 0, 1); this.lit = false; const s = this.spot = new THREE.SpotLight(0xfff0d0, 0, 90, 0.5, 0.65, 1.6); G.ctx.scene.add(s, s.target); }
  cones() { const { G } = this, C = G.lightCones; C.length = 0; const p = G.player; if (p.vehicle?.lights) { const b = p.vehicle.body, h = b.heading; C.push({ x: b.pos.x, z: b.pos.z, dx: Math.sin(h), dz: Math.cos(h), r: 60, cos: 0.86 }); } else if (p.light && !p.vehicle) { const h = Math.atan2(this.dir.x, this.dir.z); C.push({ x: p.pos.x, z: p.pos.z, dx: Math.sin(h), dz: Math.cos(h), r: 34, cos: 0.88 }); } }
  update(dt = 1 / 60) {
    const { G } = this, p = G.player, s = this.spot, v = p.vehicle; let on = 0; if (!p.light || v) this.lit = false; if (v?.lights && G.mode === 'play') { const h = v.kind === 'jeep' ? 0.95 : 0.9; T.set(0, h, v.body.spec.halfLength * 0.95).applyQuaternion(v.root.quaternion).add(v.root.position); D.set(0, -0.09, 1).applyQuaternion(v.root.quaternion); s.angle = 0.52; s.distance = 95; on = 330; } else if (p.light && G.mode === 'play' && !v) { // The torch shines ahead of the officer, or where you look while a mouse button is held. On the rifle it always follows the view.
      const free = p.item === 'torch' && !p.point && !G.cam.first, y = free ? p.heading : G.cam.yaw, up = free ? -0.12 : G.cam.pitch, k = Math.cos(up); D.set(Math.sin(y) * k, Math.sin(up), Math.cos(y) * k); if (this.lit) this.dir.lerp(D, 1 - Math.exp(-14 * dt)).normalize(); else this.dir.copy(D); this.lit = true; D.copy(this.dir);
      T.set(p.pos.x, p.pos.y + (p.crouch ? 0.95 : 1.4), p.pos.z).addScaledVector(D, 0.45); s.angle = 0.36; s.distance = 55; on = 150; }
    s.intensity = on * (0.25 + 0.75 * G.ctx.sun.night); if (on) { s.position.copy(T); s.target.position.copy(T).addScaledVector(D, 10); s.target.updateMatrixWorld(); }
  }
}
