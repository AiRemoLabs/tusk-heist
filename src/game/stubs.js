// Simple stand-ins for the other modules. Used only by dev/game.html to test the game logic.
import * as THREE from 'three';
import * as layout from '../core/layout.js';

export function createTerrain(ctx) {
  const { PLACES, ROADS, RIVER, LAKE, samplePath, nearestOnPath } = layout, N = 513, S = 2048, H = new Float32Array(N * N), M = new Uint8Array(N * N);
  const mid = ([x, z]) => { const k = Math.abs(x + 200) < 25 ? Math.max(0, Math.min(1, (48 - Math.abs(z - 180)) / 18)) : 0; return [x + (-200 - x) * k, z]; }, roads = ROADS.map(r => ({ ...r, path: samplePath(r.points, 8).map(mid) })), river = samplePath(RIVER.points, 10);
  const base = (x, z) => { const up = Math.max(0, (180 - z) / 1000); return 8 + up * 75 + (Math.sin(x * 0.011) * Math.cos(z * 0.013) * 16 + Math.sin(x * 0.031 + z * 0.02) * 5) * Math.min(1, up * 2.5 + 0.12) + Math.max(0, Math.hypot(x, z) - 850) * 0.3; };
  const sm = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const placed = (x, z) => { let h = base(x, z); for (const p of Object.values(PLACES)) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r + p.blend) h += (p.y - h) * (1 - sm((d - p.r) / p.blend)); } return h; };
  for (const r of roads) { r.h = r.path.map(([x, z]) => Math.max(2.2, placed(x, z))); for (let k = 0; k < 8; k++) for (let i = 1; i < r.h.length - 1; i++) r.h[i] = (r.h[i - 1] + r.h[i] * 2 + r.h[i + 1]) / 4; r.path.forEach(([x, z], i) => { if (Math.abs(x + 200) < 12 && Math.abs(z - 180) < 46) r.h[i] = 5; }); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i / (N - 1) * S - 1024, z = j / (N - 1) * S - 1024; let h = placed(x, z), m = 0;
    for (const r of roads) { const n = nearestOnPath(r.path, x, z), w = r.width / 2 + 1; if (n.d < w + 14) { const rh = r.h[n.i] + (r.h[n.i + 1] - r.h[n.i]) * n.t; h += (rh - h) * (1 - sm((n.d - w) / 14)); if (n.d < r.width / 2 + 0.5) m = r.kind === 'tar' ? 1 : 2; } }
    const rv = nearestOnPath(river, x, z), f = Math.hypot(x - RIVER.ford.x, z - RIVER.ford.z), dep = f < RIVER.ford.r + 20 ? RIVER.ford.depth + (RIVER.depth - RIVER.ford.depth) * sm((f - RIVER.ford.r) / 20) : RIVER.depth;
    const bank = sm((rv.d - RIVER.width / 2) / 26); if (bank < 1 && !(Math.abs(x + 200) < 9 && Math.abs(z - 180) > 21)) { h = -dep + (h + dep) * bank * bank + 0; if (rv.d < RIVER.width / 2) h = -dep * (1 - (rv.d / 15) ** 4 * 0.6); if (rv.d < 19 && m !== 1) m = 3; }
    const ld = Math.hypot(x - LAKE.x, z - LAKE.z); if (ld < LAKE.r + 40) h = Math.min(h, -LAKE.depth + (h + LAKE.depth) * sm((ld - LAKE.r * 0.7) / (LAKE.r * 0.3 + 40)));
    H[j * N + i] = h; M[j * N + i] = m;
  }
  const heightAt = (x, z) => { const u = Math.max(0, Math.min(N - 1.001, (x + 1024) / S * (N - 1))), v = Math.max(0, Math.min(N - 1.001, (z + 1024) / S * (N - 1))), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + N] * (1 - a) + H[k + N + 1] * a) * b; };
  const g = new THREE.PlaneGeometry(S, S, N - 1, N - 1).rotateX(-Math.PI / 2), p = g.attributes.position, c = new Float32Array(p.count * 3), col = new THREE.Color();
  for (let i = 0; i < p.count; i++) { p.setY(i, H[i]); col.set([0x3f5a2c, 0x3a3a3a, 0x7a4a2c, 0x5a4a35][M[i]]); c.set([col.r, col.g, col.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals();
  const object = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); object.receiveShadow = true; ctx.scene.add(object);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(S, S).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x27424a, roughness: 0.1, transparent: true, opacity: 0.8 })); ctx.scene.add(water);
  const up = new THREE.Vector3();
  return { object, heightAt, normalAt(x, z, o = up) { return o.set(heightAt(x - 1, z) - heightAt(x + 1, z), 2, heightAt(x, z - 1) - heightAt(x, z + 1)).normalize(); },
    surfaceAt(x, z) { if (heightAt(x, z) < 0) return 'water'; const m = M[Math.round((z + 1024) / S * (N - 1)) * N + Math.round((x + 1024) / S * (N - 1))]; return ['grass', 'tar', 'dirt', 'mud'][m] || 'grass'; }, update() {} };
}
export function createPipeline(ctx) {
  const L = ctx.sun.light = new THREE.DirectionalLight(0xffffff, 3), hemi = new THREE.HemisphereLight(0xbcd4ff, 0x50603a, 1); L.castShadow = true; ctx.renderer && (ctx.renderer.shadowMap.enabled = true); L.shadow.mapSize.set(2048, 2048); Object.assign(L.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, far: 400 }); ctx.scene.add(L, L.target, hemi);
  const P = { golden: [10, 0xffc58a, 3, 0xd8b48a, 0], dawn: [8, 0xffd8b0, 2, 0xb8c4cc, 0.1], day: [50, 0xfff4e0, 3.4, 0x9cc4e8, 0], dusk: [4, 0xff9a60, 1.4, 0x7a6a84, 0.45], night: [40, 0x8fa8e0, 0.7, 0x131b2c, 1] };
  return { presets: P, setTime(n) { const [e, c, i, sky, ni] = P[n]; ctx.sun.dir.set(Math.cos(e * 0.0175) * 0.7, Math.sin(e * 0.0175), Math.cos(e * 0.0175) * 0.7).normalize(); ctx.sun.color.set(c); ctx.sun.night = ni; L.color.set(c); L.intensity = i; ctx.scene.background = new THREE.Color(sky); hemi.intensity = ni ? 0.6 : 1.2; },
    render() { L.target.position.copy(ctx.camera.position); L.position.copy(ctx.camera.position).addScaledVector(ctx.sun.dir, 200); ctx.renderer.toneMapping = THREE.ACESFilmicToneMapping; ctx.renderer.render(ctx.scene, ctx.camera); }, resize(w, h) { ctx.renderer.setSize(w, h, false); }, setQuality() {}, timings: () => ({}), skipMotionBlur() {} };
}
export const createWater = () => ({ update() {}, prerender() {} });
export function createVegetation(ctx) {
  const r = layout.rng(5), g = new THREE.CylinderGeometry(0.25, 0.4, 9).translate(0, 4.5, 0), t = new THREE.ConeGeometry(3, 7, 7).translate(0, 10, 0), n = 2600, a = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x4a3524 }), n), b = new THREE.InstancedMesh(t, new THREE.MeshStandardMaterial({ color: 0x2c4a22 }), n), m = new THREE.Matrix4(); a.castShadow = b.castShadow = true;
  const paths = layout.ROADS.map(o => layout.samplePath(o.points, 8)); let k = 0;
  while (k < n) { const x = r() * 1900 - 950, z = r() * 1900 - 950, h = ctx.terrain.heightAt(x, z); if (h < 2 || Object.values(layout.PLACES).some(p => Math.hypot(x - p.x, z - p.z) < p.r + 6) || paths.some(p => layout.nearestOnPath(p, x, z).d < 7)) continue; m.makeTranslation(x, h - 0.3, z); a.setMatrixAt(k, m); b.setMatrixAt(k++, m); ctx.colliders.addCircle(x, z, 0.4, h - 2, h + 10, 'tree'); }
  a.frustumCulled = b.frustumCulled = false; ctx.scene.add(a, b); return { object: a, update() {} };
}
export function createSettlements(ctx) {
  const { PLACES: P, BRIDGE: B } = layout, o = new THREE.Group(), y = ctx.terrain.heightAt, mat = new THREE.MeshStandardMaterial({ color: 0xb8a68a });
  const box = (x, z, w, h, d, rot = 0, y0 = y(x, z)) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y0 + h / 2, z); m.rotation.y = rot; m.castShadow = m.receiveShadow = true; o.add(m); return m; };
  const house = (x, z, w, h, d, rot) => { box(x, z, w, h, d, rot); ctx.colliders.addBox(x, z, w / 2, d / 2, rot, y(x, z) - 1, y(x, z) + h, 'building'); };
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + 0.2, x = P.village.x + Math.cos(a) * 78, z = P.village.z + Math.sin(a) * 68; if (layout.ROADS.some(r => layout.nearestOnPath(layout.samplePath(r.points, 8), x, z).d < 12)) continue; house(x, z, 9, 4, 7, a); }
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) house(480 + i * 34, 622 + s * 22, 20, 9 + i % 3 * 3, 16, 0);
  for (const c of ['campA', 'campB']) for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.6; house(P[c].x + Math.cos(a) * 24, P[c].z + Math.sin(a) * 24, 6, 3, 5, a); }
  box(B.x, B.z, B.width, 0.5, B.length, 0, B.y - 0.5); ctx.scene.add(o);
  const ring = (p, n, r) => Array.from({ length: n }, (_, i) => ({ x: p.x + Math.cos(i / n * 6.283) * r, z: p.z + Math.sin(i / n * 6.283) * r, rot: i }));
  const crates = [...ring(P.campA, 5, 12), ...ring(P.campB, 7, 15)]; crates.forEach(c => { box(c.x, c.z, 1.6, 1.3, 1.6, c.rot); ctx.colliders.addBox(c.x, c.z, 0.8, 0.8, c.rot, y(c.x, c.z) - 1, y(c.x, c.z) + 1.3, 'building'); });
  return { object: o, update() {}, setNight() {}, spawns: { villagers: ring(P.village, 6, 26), townsfolk: ring({ x: 600, z: 612 }, 8, 9), campA: ring(P.campA, 6, 17), campB: ring(P.campB, 10, 22), grove: ring(P.grove, 8, 45), crates, informant: [{ x: 560, z: 634, rot: 3.1 }], buyer: [{ x: 650, z: 634, rot: 3.1 }], jeep: [{ x: -290, z: 440, rot: 2 }], bike: [{ x: -282, z: 436, rot: 2 }], cropRows: ring(P.farms, 16, 45) } };
}
const mesh = (g, c, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 })); m.position.set(x, y, z); m.castShadow = true; return m; };
export function createElephant({ kind }) {
  const h = { cow: 2.5, bull: 2.9, calf: 1.3, tusker: 3.2 }[kind], root = new THREE.Group(), g = new THREE.Group(); root.add(g);
  const b = mesh(new THREE.SphereGeometry(1, 16, 12), 0x5c5650, 0, h * 0.62, 0); b.scale.set(h * 0.28, h * 0.34, h * 0.55); const hd = mesh(new THREE.SphereGeometry(h * 0.22, 14, 10), 0x5c5650, 0, h * 0.78, h * 0.6); g.add(b, hd, mesh(new THREE.CylinderGeometry(h * 0.04, h * 0.08, h * 0.7), 0x5c5650, 0, h * 0.4, h * 0.78));
  for (const x of [-1, 1]) { for (const z of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(h * 0.08, h * 0.09, h * 0.45), 0x504a44, x * h * 0.17, h * 0.22, z * h * 0.33)); const e = mesh(new THREE.SphereGeometry(h * 0.2, 8, 8), 0x50483f, x * h * 0.27, h * 0.8, h * 0.5); e.scale.set(0.3, 1.2, 0.9); g.add(e); }
  return { root, height: h, radius: h * 0.42, set(s) { if (s.dead !== undefined) g.rotation.z = s.dead ? 1.45 : 0; }, update() {}, dispose() { root.removeFromParent(); } };
}
export function createHuman({ role }) {
  const root = new THREE.Group(), g = new THREE.Group(); root.add(g); const c = { officer: 0x6b6238, poacher: 0x4a4038, boss: 0x2a2a30, villager: 0xb8b0a0, towns: 0x7a90a8, buyer: 0x303a50 }[role] || 0x888888;
  g.add(mesh(new THREE.CapsuleGeometry(0.22, 1.0, 4, 10), c, 0, 0.85, 0), mesh(new THREE.SphereGeometry(0.13), 0x7a4f35, 0, 1.62, 0)); const gun = mesh(new THREE.BoxGeometry(0.05, 0.06, 0.8), 0x222222, 0.2, 1.25, 0.35); g.add(gun); const muzzle = new THREE.Object3D(); muzzle.position.set(0.2, 1.4, 0.75); root.add(muzzle);
  return { root, muzzle, set(s) { if (s.dead !== undefined) g.rotation.x = s.dead ? -1.5 : 0; if (s.crouch !== undefined) g.scale.y = s.crouch ? 0.7 : 1; if (s.weapon !== undefined) gun.visible = !!s.weapon; if (s.seated !== undefined) g.position.y = s.seated ? -0.8 : 0; }, update() {}, dispose() { root.removeFromParent(); } };
}
function vehicle(spec, c, bike) {
  const root = new THREE.Group(), g = new THREE.Group(), ws = []; root.add(g);
  g.add(mesh(new THREE.BoxGeometry(spec.halfWidth * 1.7, bike ? 0.4 : 0.6, spec.halfLength * (bike ? 1.1 : 1.9)), c, 0, bike ? 0.75 : 0.85, 0)); if (!bike) g.add(mesh(new THREE.BoxGeometry(1.4, 0.6, 1.5), c, 0, 1.4, -0.4));
  for (const w of spec.wheels) { const m = mesh(new THREE.CylinderGeometry(spec.wheelRadius, spec.wheelRadius, bike ? 0.1 : 0.24, 18).rotateZ(Math.PI / 2), 0x151515, w.x, spec.wheelRadius, w.z); g.add(m); ws.push(m); }
  const seat = new THREE.Object3D(); seat.position.set(bike ? 0 : 0.35, bike ? 0.95 : 0.95, bike ? -0.25 : -0.2); g.add(seat); const exit = new THREE.Object3D(); exit.position.set(bike ? 0.8 : 1.6, 0, 0); root.add(exit);
  return { root, spec, seat, exit, set(s) { if (s.lean !== undefined) g.rotation.z = s.lean; s.suspension?.forEach((d, i) => { ws[i].position.y = spec.wheelRadius + d; }); }, update() {}, dispose() { root.removeFromParent(); } };
}
export const createJeep = ({ variant = 'forest' } = {}) => vehicle({ wheelbase: 2.4, track: 1.5, wheelRadius: 0.38, halfLength: 1.95, halfWidth: 0.88, height: 1.85, wheels: [{ x: 0.75, z: 1.2 }, { x: -0.75, z: 1.2 }, { x: 0.75, z: -1.2 }, { x: -0.75, z: -1.2 }] }, variant === 'forest' ? 0x4a5a34 : 0x5a5048);
export const createBike = () => vehicle({ wheelbase: 1.4, track: 0, wheelRadius: 0.33, halfLength: 1.05, halfWidth: 0.36, height: 1.15, wheels: [{ x: 0, z: 0.7 }, { x: 0, z: -0.7 }] }, 0x8a3a22, true);
