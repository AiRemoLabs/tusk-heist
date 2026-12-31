// Finds an unobstructed camera line at runtime, so scripted shots survive trees and walls that move.
import * as THREE from 'three';
const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3(), out = new THREE.Vector3();
// How much is in the way between camera `c` and target `t`. Distant subjects only need a clear foreground.
function blocked(G, c, t) {
  const { ground } = G, { colliders } = G.ctx, gy = ground.heightAt(c.x, c.z, c.y + 1); if (c.y < gy + 0.4) c.y = gy + 0.4;
  let n = colliders.resolve({ x: c.x, z: c.z }, 0.7, c.y - 0.3, 0.6) ? 2 : 0; d.subVectors(t, c); const L = d.length(); if (L < 0.5) return n; d.divideScalar(L);
  const need = L > 40 ? 16 : L - Math.min(1.5, L * 0.35), w = Math.min(0.35, L * 0.05); side.set(d.z, 0, -d.x).normalize();
  for (const k of [0, -w, w]) { b.copy(c).addScaledVector(side, k); if (colliders.raycast(b, d, need) < need - 0.01) n++; }
  if (L <= 40 && ground.rayTerrain(c, d, need) < need - 0.01) n += 2; return n;
}
// `sample(k, cam, look)` fills the planned camera and target for k in 0..1. Returns the smallest sideways shift that clears the shot.
export function clearShift(G, sample) {
  const cam = [], look = []; for (const k of [0, 0.25, 0.5, 0.75, 1]) { const c = new THREE.Vector3(), l = new THREE.Vector3(); sample(k, c, l); cam.push(c); look.push(l); }
  const near = cam[2].distanceTo(look[2]), max = near < 12 ? Math.max(3.2, near * 1.6) : 9; let best = 1e9; out.set(0, 0, 0);
  for (let i = 0; i < 160; i++) {
    const r = max * Math.sqrt(i / 160), g = i * 2.4, x = Math.cos(g) * r, z = Math.sin(g) * r; let s = r * 0.02; const now = Math.hypot(cam[2].x + x - look[2].x, cam[2].y - look[2].y, cam[2].z + z - look[2].z); if (now < near * 0.75 || now > near * 1.3) continue;
    for (let j = 0; j < 5; j++) s += blocked(G, a.set(cam[j].x + x, cam[j].y, cam[j].z + z), look[j]);
    if (s < best) { best = s; out.set(x, 0, z); } if (s < 1) break;
  }
  return { shift: out.clone(), blocked: Math.floor(best) };
}
