// Shared animation helpers: springs, two-bone IK, gait with planted feet.
import * as THREE from 'three';
export const damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const v = Array.from({ length: 8 }, () => new THREE.Vector3()), q1 = new THREE.Quaternion(), mI = new THREE.Matrix4(), mD = new THREE.Matrix4();

// All positions in the space of the parent of `up` and `lo` (flat hierarchy). rest: {a,b,c} joints at bind. Writes position+quaternion.
export function ik2(up, lo, rest, A, C, pole, tiltRest) {
  const la = rest.a.distanceTo(rest.b), lb = rest.b.distanceTo(rest.c), d = v[0].subVectors(C, A); let L = d.length(); const max = (la + lb) * .9995; if (L > max) { d.multiplyScalar(max / L); L = max; } L = Math.max(L, Math.abs(la - lb) + .001); d.normalize();
  const x = (la * la - lb * lb + L * L) / (2 * L), h = Math.sqrt(Math.max(0, la * la - x * x));
  const n = v[1].copy(pole).addScaledVector(d, -pole.dot(d)); if (n.lengthSq() < 1e-8) n.set(0, 0, 1).addScaledVector(d, -d.z); n.normalize();
  const K = v[2].copy(A).addScaledVector(d, x).addScaledVector(n, h), E = v[7].copy(A).addScaledVector(d, L);
  limb(up, rest.a, rest.b, rest.pole, A, K, n); limb(lo, rest.b, rest.c, rest.pole, K, E, n); return E;
}
const mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3();
function basis(m, a, b, pole) { by.subVectors(b, a).normalize(); bx.crossVectors(by, pole).normalize(); bz.crossVectors(bx, by); return m.makeBasis(bx, by, bz); }
export function limb(bone, a0, b0, pole0, a, b, pole) { basis(mA, a0, b0, pole0); basis(mB, a, b, pole); bone.position.copy(a); mB.multiply(mA.transpose()); bone.quaternion.setFromRotationMatrix(mB); }

// feet: [{ home:Vector3(root space), phase }]. After update each foot has pos (root space), air 0..1, s (swing 0..1 or -1), st (stance 0..1).
export class Gait {
  constructor(root, feet, o) {
    this.root = root; this.o = o; this.t = Math.random(); this.prev = new THREE.Matrix4(); this.first = true; this.v = 0;
    this.feet = feet.map(f => ({ ...f, pos: f.home.clone(), from: f.home.clone(), sw: -1, st: .5, air: 0, solo: false }));
  }
  update(dt, speed, turn, ground) {
    const { root, o, feet } = this; root.updateWorldMatrix(true, false);
    if (this.first || dt <= 0) { this.prev.copy(root.matrixWorld); if (dt > 0) this.first = false; }
    mD.copy(root.matrixWorld).invert().multiply(this.prev);                       // previous root space -> current root space
    const e = mD.elements, moved = Math.hypot(e[12], e[14]), expect = Math.abs(speed) * dt, sc = root.matrixWorld.getMaxScaleOnAxis() || 1;
    const jump = moved > Math.max(1.5, expect * 6);
    if (jump || (expect > 1e-4 && moved < expect * .08 / sc)) mD.makeTranslation(0, 0, -speed * dt);  // teleport, or walking on the spot
    this.prev.copy(root.matrixWorld);
    this.v = damp(this.v, speed, 10, dt); const sp = Math.abs(this.v), dir = Math.sign(this.v) || 1, moving = Math.abs(speed) > .08;
    const stride = o.stride(sp), duty = o.duty(sp), f = Math.max(sp / stride, moving ? .25 : 0), swing = 1 - duty; this.duty = duty; this.f = f;
    if (moving) this.t = (this.t + f * dt) % 1;
    let busy = feet.some(F => F.sw >= 0 && F.solo);
    for (const F of feet) {
      if (jump) { F.pos.copy(F.home); F.sw = -1; }
      F.pos.applyMatrix4(mD); F.from.applyMatrix4(mD);
      const p = (this.t + F.phase) % 1; let tx = F.home.x, tz = F.home.z, s = -1;
      if (moving) {
        const half = sp * duty / f * .5 * dir; tz += half + (o.bias || 0); const a = turn * duty / f * .5; const X = tx * Math.cos(a) + tz * Math.sin(a), Z = tz * Math.cos(a) - tx * Math.sin(a); tx = X; tz = Z;
        F.solo = false; if (p < swing) { s = p / swing; if (F.sw < 0 || F.sw > s + .3) F.from.copy(F.pos); } else F.st = (p - swing) / duty;
      } else {
        const er = Math.hypot(F.pos.x - tx, F.pos.z - tz);
        if (F.sw >= 0) { s = F.sw + dt / o.step; F.solo = true; if (s >= 1) s = -1; } else if (!busy && er > o.slack) { s = 0; F.from.copy(F.pos); F.solo = true; busy = true; }
        F.st = .5;
      }
      if (s >= 0) { const k = sstep(.02, .96, s); F.pos.x = lerp(F.from.x, tx, k); F.pos.z = lerp(F.from.z, tz, k); }
      F.sw = s; F.air = damp(F.air, s >= 0 ? Math.sin(Math.PI * Math.pow(s, .85)) : 0, s >= 0 ? 60 : 25, dt);
      let gy = 0; if (ground) { v[3].copy(F.pos).applyMatrix4(root.matrixWorld); gy = clamp((ground(v[3].x, v[3].z) - root.matrixWorld.elements[13]) / sc, -.6, .6); } F.gy = damp(F.gy || 0, gy, 14, dt);
      const lift = moving ? o.lift(sp) : o.lift(.6); F.pos.y = F.gy + F.home.y + F.air * lift;
    }
  }
}
