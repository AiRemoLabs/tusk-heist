// The V key: how the player sees the officer. One choice for walking and one for vehicles, both saved with the settings.
import * as THREE from 'three';
import { EYE_KEY } from './eye-preview.js';
import { EYES } from '../actors/eyes.js';
import { clamp, damp, wrap } from './util.js';
export const FOOT = [['third', 'Third person'], ['close', 'Over the shoulder'], ['first', 'First person']];
export const CAR = [['chase', 'Behind the vehicle'], ['far', 'Far behind'], ['driver', 'Driver\'s eyes'], ['bonnet', 'Bonnet']];
const HOOD = { jeep: new THREE.Vector3(0, 1.72, 0.55), bike: new THREE.Vector3(0, 1.32, 0.62) };
const NEAR = 0.25, CLOSE = 0.07; // metres in front of the eyes where the picture begins; at eye level it must be close, or it cuts off hands and arms
const at = new THREE.Vector3(), q = new THREE.Quaternion(), turn = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), BACK = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
// How far a person can look to the side without moving the feet or leaving the seat, and how fast the body turns after the head (radians).
export const NECK = { side: 1.35, start: 0.9, rate: 5.5 };
export const LEVEL = 0.09; // where the officer's own eyes rest on foot: a little above level. In vehicles the player sets it (eye-preview.js)
export class Views {
  constructor(G) { this.G = G; this.off = 0; this.last = null; this.eye = new THREE.Vector3(); this.kind = ''; }
  get foot() { return this.G.settings.viewFoot; }
  get car() { return this.force || this.G.settings.viewCar; }
  // Where the driver's eyes rest, in radians above level.
  rest(kind) { const d = this.G.settings[EYE_KEY[kind]]; return kind && Number.isFinite(d) ? d * Math.PI / 180 : LEVEL; }
  // Once a frame, before anything reads the keys.
  frame() {
    const { G } = this, p = G.player; if (G.eyes?.on) return; if (G.cut.active || G.mode !== 'play') this.lens(''); if (!G.input.hit('KeyV') || G.cut.active || p.dead || p.swimming) return;
    const car = !!p.vehicle, list = car ? CAR : FOOT, key = car ? 'viewCar' : 'viewFoot', i = list.findIndex(v => v[0] === G.settings[key]), n = list[(i + 1) % list.length]; G.setSetting(key, n[0]); G.hud.toast(n[1], 1.4); G.audio.ui(0); G.pipeline?.skipMotionBlur?.();
  }
  // Framing of the two views that are only nearer or farther than the usual ones.
  frameFor(p, v, dist, side, fov, base, aim) {
    if (v) { if (this.car === 'far') { dist += (v.kind === 'jeep' ? 4.6 : 3.4) * (1 - aim); base.y += 0.7 * (1 - aim); } } else if (this.foot === 'close' && !p.swimming) { dist = dist * (1 - aim) * 0.56 + dist * aim; side -= 0.08 * (1 - aim); fov += 4 * (1 - aim); }
    return { dist, side, fov };
  }
  // Eye-level views begin close in front of the eyes and leave out the officer's head.
  lens(kind) { const c = this.G.ctx.camera, own = !!kind && !kind.endsWith('bonnet'), near = own ? CLOSE : NEAR; EYES.value = own ? 1 : 0; if (c.near !== near) { c.near = near; c.updateProjectionMatrix(); } }
  // Views from the officer's own eyes or from the bonnet. Returns false when the usual camera should run.
  eyes(dt) {
    const { G } = this, { cam, player: p } = G, v = p.vehicle, kind = p.dead || p.swimming ? '' : v ? (this.car === 'driver' || this.car === 'bonnet' ? v.kind + this.car : '') : this.foot === 'first' ? 'first' : '', c = cam.cam;
    cam.first = !!kind;
    this.lens(kind); p.actor.set({ upright: kind === 'bikedriver' });
    if (!kind) { if (this.kind) { this.kind = ''; cam.y = null; cam.len = undefined; } return false; } const fresh = kind !== this.kind, own = !kind.endsWith('bonnet'); this.kind = kind; if (fresh && own) cam.pitch = this.rest(v?.kind);
    if (v) {
      // The mouse looks around inside the vehicle; the view comes back to the front once it rests.
      const h = v.body.heading; const most = this.car === 'driver' ? NECK.side : 2.3; if (fresh) this.off = 0; else this.off = clamp(this.off + wrap(cam.yaw - this.last), -most, most); if (cam.idle > 1.1 && Math.abs(v.body.speed) > 1.5) { this.off = damp(this.off, 0, 2.2, dt); cam.pitch = damp(cam.pitch, own ? this.rest(v.kind) : -0.1, 2, dt); }
      cam.yaw = this.last = wrap(h + this.off); v.root.updateWorldMatrix(true, false);
      if (this.car === 'bonnet') at.copy(HOOD[v.kind]).applyMatrix4(v.root.matrixWorld); else { p.actor.head.getWorldPosition(at); v.root.getWorldQuaternion(q); const down = Math.max(0, -cam.pitch), d = v.kind === 'bike' ? -0.01 + Math.min(1, Math.max(down, Math.abs(this.off)) / 0.6) * 0.1 + down * 0.1 : 0.08 + down * 0.085; at.add(turnBy(Math.sin(this.off) * d, 0.11, Math.cos(this.off) * d)); }
      // Leans and pitches with the vehicle, a little less than fully, which is easier on the stomach.
      v.root.getWorldQuaternion(q); e.setFromQuaternion(q); e.x *= 0.75; e.z *= v.kind === 'bike' ? 0.6 : 0.75; q.setFromEuler(e); c.position.copy(at); cam.fov = damp(cam.fov, p.aim ? 44 : v.kind === 'bike' && own ? 75 : 66, 8, dt);
      turn.setFromEuler(e.set(-cam.pitch - cam.kick + (v.kind === 'bike' && this.car === 'driver' ? 0.36 * (1 - cam.aimK) * (1 - Math.min(1, Math.abs(this.off)) * 0.6) * clamp(1 + cam.pitch / 1.15, 0, 1) : 0), this.off, 0)); c.quaternion.copy(q).multiply(turn).multiply(BACK);
    } else {
      // The head turns only so far; past that the view waits for the body, which follows at a person's pace (officer.js).
      if (fresh && !p.seat) p.heading = cam.yaw; cam.yaw = wrap(p.heading + clamp(wrap(cam.yaw - p.heading), -NECK.side, NECK.side));
      p.actor.root.updateWorldMatrix(true, false); p.actor.head.getWorldPosition(at).sub(p.pos); at.y += 0.1; if (fresh) this.eye.copy(at); else this.eye.lerp(at, 1 - Math.exp(-14 * dt));
      // The eyes sit in front of the neck; looking down brings them farther forward, over the chest.
      const d = 0.05 + Math.max(0, -cam.pitch) * 0.145;
      c.position.set(p.pos.x + this.eye.x + Math.sin(cam.yaw) * d, p.pos.y + this.eye.y, p.pos.z + this.eye.z + Math.cos(cam.yaw) * d); cam.fov = damp(cam.fov, p.aim ? 36 : 64, 9, dt);
      turn.setFromEuler(e.set(-cam.pitch - cam.kick, cam.yaw, 0)); c.quaternion.copy(turn).multiply(BACK);
    }
    cam.dist = 0.2; (cam.dir ??= new THREE.Vector3()).set(0, 0, -1).applyQuaternion(c.quaternion); cam.applyShake(c); if (Math.abs(c.fov - cam.fov) > 0.01) { c.fov = cam.fov; c.updateProjectionMatrix(); } c.updateMatrixWorld(); return true;
  }
}
const off = new THREE.Vector3(); function turnBy(x, y, z) { return off.set(x, y, z).applyQuaternion(q); }
