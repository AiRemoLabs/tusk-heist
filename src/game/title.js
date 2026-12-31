// Slow camera passes over the living world behind the title screen.
import * as THREE from 'three';
import { clearShift } from './view.js';
const A = new THREE.Vector3(), B = new THREE.Vector3();
export class TitleShots {
  constructor(G) { this.G = G; this.on = false; }
  start() {
    const { G } = this; this.on = true; this.t = 0; this.i = -1; G.player.actor.root.visible = false; G.setTime('golden'); const F = G.layout.RIVER.ford; this.h = G.herd.spawn('title', F.x - 6, F.z + 24, ['cow', 'cow', 'calf', 'bull', 'cow', 'calf'], { heading: Math.PI, trail: [[F.x, F.z], [F.x - 10, F.z - 60], [F.x - 60, F.z - 190], [-520, -120]], pace: 1.5 }); this.h.free = true;
    const gy = (x, z, o) => Math.max(0, G.ground.heightAt(x, z)) + o; this.shots = [
      { dur: 22, a: [F.x + 54, gy(F.x + 54, F.z - 8, 5), F.z - 6], b: [F.x + 34, gy(F.x + 34, F.z - 26, 3.6), F.z - 26], la: [F.x - 6, 2, F.z + 4], lb: [F.x - 10, 3, F.z - 34], fov: 36 },
      { dur: 20, a: [-60, gy(-60, 130, 34), 150], b: [-120, gy(-120, 90, 40), 90], la: [-120, 40, -300], lb: [-60, 60, -500], fov: 44 },
      { dur: 18, a: [-205, gy(-205, 390, 14), 398], b: [-225, gy(-225, 380, 9), 372], la: [-300, 14, 460], lb: [-300, 12, 455], fov: 40 },
    ];
    for (const s of this.shots) { const v = clearShift(G, (k, c, l) => { c.set(...s.a).lerp(B.set(...s.b), k); l.set(...s.la).lerp(B.set(...s.lb), k); }); s.blocked = v.blocked; for (const p of [s.a, s.b]) { p[0] += v.shift.x; p[2] += v.shift.z; } }
  }
  stop() { if (!this.on) return; this.on = false; this.G.herd.clear(); this.G.player.actor.root.visible = true; }
  update(dt) {
    if (!this.on) return; const c = this.G.ctx.camera; this.t += dt; if (this.i < 0 || this.t > this.shots[this.i].dur) { this.i = (this.i + 1) % this.shots.length; this.t = 0; if (this.i === 0 && this.t0) { this.G.herd.clear(); this.start(); this.i = 0; } this.t0 = true; this.G.pipeline?.skipMotionBlur?.(); }
    const s = this.shots[this.i], k = this.t / s.dur; A.set(...s.a).lerp(B.set(...s.b), k); c.position.copy(A); const y = this.G.ground.heightAt(A.x, A.z) + 1; if (c.position.y < y) c.position.y = y; A.set(...s.la).lerp(B.set(...s.lb), k); c.up.set(0, 1, 0); c.lookAt(A); if (c.fov !== s.fov) { c.fov = s.fov; c.updateProjectionMatrix(); } c.updateMatrixWorld();
  }
}
