// Letterboxed in-engine cutscenes: a list of camera moves with lines and actions. Can be skipped.
import * as THREE from 'three';
import { clearShift } from './view.js';
const A = new THREE.Vector3(), B = new THREE.Vector3(), L = new THREE.Vector3(), ease = t => t * t * (3 - 2 * t), get = (f, out) => { const v = typeof f === 'function' ? f() : f; return out.set(v.x ?? v[0], v.y ?? v[1], v.z ?? v[2]); };
export class Cutscene {
  constructor(G) { this.G = G; this.active = false; this.look = new THREE.Vector3(); }
  // shots: [{ dur, from, to, look, lookTo, fov, say: [who, text], sfx(), run() }]
  play(shots, done, opt = {}) {
    if (this.active) this.finish(); const { G } = this; Object.assign(this, { shots, done, i: -1, t: 0, active: true, opt }); G.hud.letterbox(true); G.input.clear(); G.audio.horn(false); this.saved = G.player.actor.root.visible; if (opt.hidePlayer) G.player.actor.root.visible = false; this.next();
  }
  next() { const { G } = this; this.i++; this.t = 0; const s = this.shots[this.i]; if (!s) return this.finish(); s.run?.(); s.ran = true; this.dur = s.dur; if (s.say) { this.dur = Math.max(s.dur, G.voices.length(...s.say) + 0.5); G.hud.line(s.say[0], s.say[1], this.dur + 0.2, true); } const after = this.shots[this.i + 1]?.say; if (after) G.voices.prepare(...after); const v = clearShift(G, (k, c, l) => this.aim(s, k, c, l)); this.shift = v.shift; this.blocked = v.blocked; G.pipeline?.skipMotionBlur?.(); this.place(0); }
  aim(s, k, cam, look) { get(s.from, A); get(s.to || s.from, B); cam.lerpVectors(A, B, k); get(s.look, A); get(s.lookTo || s.look, B); look.lerpVectors(A, B, k); }
  skip() { if (!this.active) return; for (let i = this.i + 1; i < this.shots.length; i++) this.shots[i].run?.(); this.finish(); }
  finish() { if (!this.active) return; const { G } = this, d = this.done; this.active = false; this.done = null; for (const s of this.shots) s.ran = false; G.player.actor.root.visible = true; if (!this.opt.keepBars) G.hud.letterbox(false); G.hud.clearLine(); G.input.clear(); G.cam.y = null; G.pipeline?.skipMotionBlur?.(); d?.(); }
  place(dt) {
    const s = this.shots[this.i], c = this.G.ctx.camera, k = s.linear ? Math.min(1, this.t / this.dur) : ease(Math.min(1, this.t / this.dur)); this.aim(s, k, c.position, this.look); c.position.add(this.shift);
    const g = this.G.ground, y = g.heightAt(c.position.x, c.position.z, c.position.y + 1) + 0.4; if (c.position.y < y) c.position.y = y; if (c.position.y < 0.5) c.position.y = 0.5;
    const t = this.G.time; c.position.x += Math.sin(t * 0.7) * 0.012; c.position.y += Math.sin(t * 0.9 + 1) * 0.012; c.up.set(0, 1, 0); c.lookAt(this.look); const f = s.fov || 38; if (c.fov !== f) { c.fov = f; c.updateProjectionMatrix(); } c.updateMatrixWorld();
  }
  update(dt) { if (!this.active) return; this.t += dt; if (this.t >= this.dur) { this.next(); if (!this.active) return; } this.place(dt); }
}
