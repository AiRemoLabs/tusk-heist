// Jungle, palms, bushes and grass. createVegetation(ctx) -> { object, update(dt), coverTex }
// Every plant is modelled in code (plants/build.js), placed by seeded rules, and drawn instanced in three stages:
// full model -> reduced model -> baked impostor, with dithered cross-fades.
import { HIDES } from './buildings/plan.js';
import * as THREE from 'three';
import { PLACES, RIVER, ROADS, BRIDGE, LAKE, FALLS, WORLD_SIZE, samplePath, nearestOnPath } from '../core/layout.js';
import { U, mirror, mulberry, clamp, smooth, lerp } from './plants/shared.js';
import { bakeLeafAtlas, bakeBark } from './plants/atlas.js';
import { buildAll } from './plants/build.js';
import { createMaterials, bakeImpostors, createImpostorMaterial } from './plants/materials.js';
import { createShola } from './plants/shola.js';
import { createGrass } from './vegetation-grass.js';

const HALF = WORLD_SIZE / 2, FN = 1024, FS = WORLD_SIZE / FN;
const vh = (x, z) => { let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function vnoise(x, z) { const i = Math.floor(x), j = Math.floor(z); let f = x - i, g = z - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); return lerp(lerp(vh(i, j), vh(i + 1, j), f), lerp(vh(i, j + 1), vh(i + 1, j + 1), f), g); }
const fbm = (x, z) => vnoise(x, z) * 0.55 + vnoise(x * 2.1 + 9, z * 2.1 + 4) * 0.28 + vnoise(x * 4.3 + 2, z * 4.3 + 7) * 0.17;

// Distance (m) to the edge of the nearest road, and to the river centre line, on a 2 m grid.
function fields() {
  const road = new Float32Array(FN * FN).fill(99), river = new Float32Array(FN * FN).fill(999), clear = new Float32Array(FN * FN).fill(99);
  const stamp = (f, path, off, R) => { for (const [x, z] of path) { const i0 = Math.max(0, Math.floor((x - R + HALF) / FS)), i1 = Math.min(FN - 1, Math.ceil((x + R + HALF) / FS)), j0 = Math.max(0, Math.floor((z - R + HALF) / FS)), j1 = Math.min(FN - 1, Math.ceil((z + R + HALF) / FS)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot((i + 0.5) * FS - HALF - x, (j + 0.5) * FS - HALF - z) - off; const k = j * FN + i; if (d < f[k]) f[k] = d; } } };
  for (const r of ROADS) stamp(road, samplePath(r.points, 2), r.width / 2 + (r.stacked ? 3.9 : 0), 28); stamp(river, samplePath(RIVER.points, 5), 0, 90); stamp(river, samplePath(FALLS.channel, 5), -9.5, 80); stamp(river, [[FALLS.pool.x, FALLS.pool.z]], 4, 80); stamp(road, samplePath(FALLS.stream, 2), 2.6, 20); stamp(clear, samplePath(FALLS.channel, 3), 13, 40); stamp(clear, [[FALLS.pool.x, FALLS.pool.z]], 27, 55); // open water and an open view of the waterfall
  const at = (f, x, z) => { const i = clamp((x + HALF) / FS - 0.5, 0, FN - 1.001), j = clamp((z + HALF) / FS - 0.5, 0, FN - 1.001), a = i | 0, b = j | 0, u = i - a, v = j - b, k = b * FN + a; return lerp(lerp(f[k], f[k + 1], u), lerp(f[k + FN], f[k + FN + 1], u), v); };
  return { open: (x, z) => at(clear, x, z) < 0, road: (x, z) => at(road, x, z), river: (x, z) => at(river, x, z) };
}

export function createVegetation(ctx) {
  const t0 = performance.now(), { terrain, renderer, scene } = ctx, F = fields(), R2 = mulberry(4711), q = ctx.quality?.level || 'high';
  const H = (x, z) => terrain.heightAt(x, z), nv = new THREE.Vector3(); const slope = (x, z) => { const n = terrain.normalAt(x, z, nv) || nv; return n.y; };
  const P = PLACES, dist = (p, x, z) => Math.hypot(x - p.x, z - p.z);
  // 0 inside a pad, 1 outside its blend
  const pads = (x, z) => { let k = 1; for (const n in P) { const p = P[n], d = dist(p, x, z), clear = n === 'grove' ? 0.55 : n === 'sanctuary' ? 0.85 : 1.02; k *= smooth(p.r * clear, p.r * clear + p.blend * 0.4 + 4, d); } return k; };
  const jungle = (x, z, h) => { const wob = (vnoise(x / 70, z / 70) - 0.5) * 60; return Math.max(smooth(235, 185, z + wob), smooth(17, 32, h + wob * 0.12), smooth(880, 980, Math.max(Math.abs(x), z))); };
  const isl = { village: P.village, farms: P.farms, town: P.town };
  const nearHome = (x, z) => { let k = 0; for (const n in isl) { const p = isl[n], d = dist(p, x, z); k = Math.max(k, smooth(p.r * 0.72, p.r * 0.95, d) * smooth(p.r + 110, p.r + 25, d)); } return k; };

  // ---- models and materials ----
  const atlas = bakeLeafAtlas(renderer, q === 'high' ? 4096 : 2048), bark = bakeBark(renderer), kinds = buildAll(), trees = kinds.filter(k => k.tree), low = kinds.filter(k => !k.tree);
  const id = {}; kinds.forEach((k, i) => id[k.name] = i); const TRANS = { teakA: 1.25, teakB: 1.25, banana: 1.5, bamboo: 1.25, bambooB: 1.25, fern: 1.3, fernB: 1.3, egrass: 1.3, herb: 1.2, shola: 0.7, mango: 0.7, tea: 0.7 };
  const lodK = q === 'low' ? 0.65 : q === 'medium' ? 0.82 : 1; for (const k of kinds) { k.trans = TRANS[k.name] || 1; k.d0 *= lodK; k.d1 *= lodK; }
  const imp = bakeImpostors(renderer, trees, atlas, bark, q === 'high' ? 256 : 128), impMat = createImpostorMaterial(imp, trees), M = createMaterials(atlas, bark);
  const object = new THREE.Group(); object.name = 'vegetation'; object.matrixAutoUpdate = false; scene.add(object);

  // ---- tree placement ----
  const CH = 64, CN = WORLD_SIZE / CH, chunks = Array.from({ length: CN * CN }, () => []), cover = new Float32Array(256 * 256), list = [];
  const blocked = (x, z, r) => { let b = false; ctx.colliders?.query(x, z, r, c => { if (c.tag !== 'tree') { if (c.box) { const dx = x - c.x, dz = z - c.z, lx = Math.abs(dx * c.c - dz * c.sn), lz = Math.abs(dx * c.sn + dz * c.c); if (lx < c.hx + r && lz < c.hz + r) b = true; } else if (Math.hypot(x - c.x, z - c.z) < c.r + r) b = true; } }); return b; };
  // Herds cross here on the bike and the jeep; trunks on the banks knock a rider off.
  const fordLane = samplePath([[-395, 250], [RIVER.ford.x, RIVER.ford.z + 8], [RIVER.ford.x - 6, RIVER.ford.z - 48]], 3);
  const onFord = (x, z) => nearestOnPath(fordLane, x, z).d < 5.6;
  const put = (name, x, z, h, s, rnd = R2) => {
    const k = id[name], K = kinds[k], t = [x, h - 0.12 * s, z, s, rnd() * 6.283, clamp(0.5 + (vnoise(x / 60, z / 60) - 0.5) * 0.9 + (rnd() - 0.5) * 0.7), rnd(), k]; t.trunk = K.trunkR * s; list.push(t);
    const cx = clamp(Math.floor((x + HALF) / CH), 0, CN - 1), cz = clamp(Math.floor((z + HALF) / CH), 0, CN - 1); if (Math.abs(x) < HALF && Math.abs(z) < HALF) chunks[cz * CN + cx].push(t);
    if (K.trunkR && !K.soft && Math.abs(x) < HALF && Math.abs(z) < HALF) ctx.colliders?.addCircle(x, z, Math.max(0.12, K.trunkR * s), h - 1, h + K.height * s * 0.8, 'tree');
    const R = K.radius * 0.72 * s / 8, i0 = (x + HALF) / 8, j0 = (z + HALF) / 8; for (let j = Math.floor(j0 - R); j <= j0 + R; j++) for (let i = Math.floor(i0 - R); i <= i0 + R; i++) if (i >= 0 && j >= 0 && i < 256 && j < 256 && Math.hypot(i + 0.5 - i0, j + 0.5 - j0) < R + 0.3) cover[j * 256 + i] += 0.55;
    return t;
  };
  const shola = createShola(ctx, H, vnoise), { grove, convex } = shola;
  // Hill trees wait in `hill` until all are chosen: one that would stand alone against the sky becomes a bush.
  const hill = [], plant = (name, x, z, h, s) => { if (h < 28) put(name, x, z, h, s); else hill.push([name, x, z, h, s]); };
  const settle = () => {
    const S = 22, W = 270, off = 2970, g = new Array(W * W), at = v => Math.floor((v + off) / S); let c;
    for (const t of hill) { const k = at(t[2]) * W + at(t[1]); (g[k] || (g[k] = [])).push(t); }
    // neighbours within R, trees counted apart from bushes; six are enough to know
    const count = (x, z, R) => { let n = -1, t = 0; const a = at(x), b = at(z); for (let j = b - 1; j <= b + 1; j++) for (let i = a - 1; i <= a + 1; i++) { const q = g[j * W + i]; if (q) for (const o of q) if ((o[1] - x) ** 2 + (o[2] - z) ** 2 < R * R) { n++; if (o[0] !== 'thicket' && ++t > 9) return [n, t]; } } return [n, t]; };
    for (const h0 of hill) { let [name, x, z, h, s] = h0; const [n, t] = count(x, z, Math.max(Math.abs(x), Math.abs(z)) > 1640 ? 22 : 15);
      if (name !== 'thicket') { if (t < 10 && (t < 4 || convex(x, z, h, 32) > 2 || convex(x, z, h, 60) > 6)) { name = 'thicket'; s = Math.min(1.3, s); h -= 0.3; } else if (name.startsWith('rain') && convex(x, z, h, 32) > 4) { name = 'shola'; s *= 1.1; } }
      if (name === 'thicket' && (n < 4 && convex(x, z, h, 32) > 1.5 || n < 1)) continue;
      put(name, x, z, h, s); }
    hill.length = 0;
  };
  // Hill forest above the lowland belt: groves with a skirt of bushes. Returns true when it has dealt with the spot.
  const highland = (x, z, h, ny, u, sc) => {
    const g = grove(x, z, h); if (g >= 0.98 && h < 150) return false; if (ny < 0.6) return true;
    if (g > 0.5) { if (h < 165 && R2() < smooth(180, 145, h)) return false; plant('shola', x, z, h, (0.8 + u * 0.55) * lerp(0.72, 1.05, smooth(0.5, 0.95, g)) * sc); }
    else if (g > 0.16) { if (u < smooth(0.08, 0.5, g) * 0.8) plant('thicket', x, z, h - 0.25, (0.5 + R2() * 0.55) * sc); }
    return true;
  };
  const G = 7.0;
  for (let gz = -HALF; gz < HALF; gz += G) for (let gx = -HALF; gx < HALF; gx += G) {
    const x = gx + R2() * G, z = gz + R2() * G, r = R2(), r1 = R2(), r2 = R2(); if (Math.abs(x) > HALF - 2 || Math.abs(z) > HALF - 2) continue;
    const rd = F.road(x, z); if (rd < 3.0 || F.open(x, z) || onFord(x, z)) continue; const h = H(x, z); if (h < 0.75) continue; const pd = pads(x, z); if (pd <= 0) continue;
    const J = jungle(x, z, h), ny = slope(x, z), wet = F.river(x, z), n = fbm(x / 45, z / 45);
    if (h > 125 && J > 0.5) { if (highland(x, z, h, ny, r2, 1)) continue; }
    const dens = J * pd * smooth(0.60, 0.76, ny) * lerp(1, 0.62, smooth(0.60, 0.72, n)) * smooth(2.6, 7, rd + 3.2);
    if (r < dens) {
      const teak = smooth(0.58, 0.66, vnoise(x / 190 + 31, z / 190 + 7)) * smooth(110, 60, h) * smooth(1, 3, h), bam = smooth(0.62, 0.74, vnoise(x / 38 + 3, z / 38 + 90)) * smooth(140, 90, h) + (wet < 45 ? 0.16 : 0);
      const wide = h > 90 ? h - (H(x + 45, z) + H(x - 45, z) + H(x, z + 45) + H(x, z - 45)) / 4 : 0; if (wide > 17) continue;
      const crest = h - (H(x + 20, z) + H(x - 20, z) + H(x, z + 20) + H(x, z - 20)) / 4;
      if (crest > 8 || (ny < 0.72 && h > 60)) { if (crest < 7 && ny < 0.86 && r1 < 0.5) plant(r2 < 0.2 ? 'shola' : 'thicket', x, z, h - 0.5, 0.6 + R2() * 0.5); }
      else if (r1 < teak * 0.9) plant(r2 < 0.5 ? 'teakA' : 'teakB', x, z, h, 0.8 + R2() * 0.4);
      else if (R2() < bam) plant(r2 < 0.55 ? 'bamboo' : 'bambooB', x, z, h, 0.8 + R2() * 0.4);
      else { const edge = rd < 7 || J < 0.8; const u = R2(); plant(edge ? (u < 0.45 ? 'rainC' : u < 0.75 ? 'rainD' : 'rainB') : u < 0.24 ? 'rainA' : u < 0.5 ? 'rainB' : u < 0.78 ? 'rainC' : 'rainD', x, z, h, 0.72 + r2 * 0.5); }
    } else if (J < 0.5 && ny > 0.8) {
      const home = nearHome(x, z), bank = wet < 48 && wet > RIVER.width / 2 + 4 ? 0.10 : 0, grove = smooth(0.62, 0.72, vnoise(x / 40 + 55, z / 40)); if (r1 > 0.014 + home * 0.11 + bank + grove * 0.16) continue; if (blocked(x, z, 3.2)) continue;
      const u = r2, s = 0.82 + R2() * 0.35; if (home > 0.3 || bank) put(u < 0.42 ? 'cocoA' : u < 0.66 ? 'cocoB' : u < 0.76 ? 'areca' : u < 0.86 ? 'banana' : u < 0.93 ? 'mango' : 'jack', x, z, h, s); else put(u < 0.34 ? 'mango' : u < 0.5 ? 'jack' : u < 0.72 ? 'cocoA' : u < 0.84 ? 'teakB' : 'bambooB', x, z, h, s);
    }
  }
  // outer ring: impostors only, so the hills beyond the playable square stay wooded
  for (const [I, E, S, sc] of [[HALF, 1640, 10.5, 1], [1640, 2900, 17, 1.35]]) for (let gz = -E; gz < E; gz += S) for (let gx = -E; gx < E; gx += S) {
    if (Math.max(Math.abs(gx), Math.abs(gz)) < I - S * 0.5) continue; const x = gx + R2() * S, z = gz + R2() * S, v = R2(), w = R2(); if (Math.max(Math.abs(x), Math.abs(z)) < I + 1) continue; const h = H(x, z); if (h < 1.5) continue;
    const ny = slope(x, z), J = Math.max(smooth(200, 60, z + vnoise(x / 60, z / 60) * 80), smooth(17, 40, h)) * 0.95 + 0.06;
    // groves are drawn at up to three times the lowland density: a closed canopy, or nothing
    if (h > 125) { let own = false; const m = S > 12 ? 3 : 2; for (let k = 0; k < m; k++) { const a = k ? x + (R2() - 0.5) * S * 1.3 : x, b = k ? z + (R2() - 0.5) * S * 1.3 : z, y = k ? H(a, b) : h; if (Math.max(Math.abs(a), Math.abs(b)) < HALF + 1) continue; if (highland(a, b, y, k ? slope(a, b) : ny, R2(), S > 12 ? 1.2 : 1)) own = true; else if (!k) break; } if (own) continue; }
    if (w > J * smooth(0.52, 0.72, ny)) continue; if (h > 70 && convex(x, z, h, 45) > 14) continue;
    plant(v < 0.3 ? 'rainA' : v < 0.6 ? 'rainB' : v < 0.9 ? 'rainC' : 'bamboo', x, z, h, (0.95 + R2() * 0.5) * sc); }
  // thickets: fill the understorey and forest edges, in clumps that leave walkable gaps
  for (let gz = -HALF; gz < HALF; gz += 7.4) for (let gx = -HALF; gx < HALF; gx += 7.4) {
    const x = gx + R2() * 7.4, z = gz + R2() * 7.4, u = R2(), s = 0.55 + R2() * 0.75; if (Math.abs(x) > HALF - 3 || Math.abs(z) > HALF - 3) continue; const rd = F.road(x, z); if (rd < 4.8 || F.open(x, z) || onFord(x, z)) continue; const h = H(x, z); if (h < 0.9) continue; const J = jungle(x, z, h) * pads(x, z); if (J < 0.05) continue;
    const n = vnoise(x / 17 + 70, z / 17); if (u > J * (0.10 + 0.55 * smooth(0.45, 0.70, n)) * smooth(0.52, 0.64, slope(x, z)) * (h > 125 ? smooth(0.1, 0.6, grove(x, z, h)) : 1)) continue; if (h > 28 && convex(x, z, h, 20) > 3.5) continue; plant('thicket', x, z, h, s); }
  settle();
  // home gardens: areca rows and banana patches just outside the pads
  for (const [n, cnt] of [['village', 9], ['farms', 6], ['town', 7]]) for (let k = 0; k < cnt; k++) { const p = P[n], a = R2() * 6.283, d = p.r * (0.86 + R2() * 0.3) + 6, kind = R2() < 0.55 ? 'areca' : 'banana', cx = p.x + Math.cos(a) * d, cz = p.z + Math.sin(a) * d, c = Math.cos(a), s = Math.sin(a), sp = kind === 'areca' ? 2.7 : 3.6;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) { const u = (i - 1.5) * sp + R2() * 0.5, v = (j - 2) * sp + R2() * 0.5, x = cx + c * u - s * v, z = cz + s * u + c * v, h = H(x, z); if (F.road(x, z) < 3 || h < 1.2 || F.river(x, z) < 22 || dist(P.farms, x, z) < P.farms.r || blocked(x, z, 2.2)) continue; put(kind, x, z, h, 0.8 + R2() * 0.4); } }

  // bushes to hide in round the camps and the old grove
  { const r = mulberry(8123); for (const o of HIDES) for (const [a, b, s] of [[0, 0, 0.38], [0.8, 0.5, 0.33], [-0.7, 0.7, 0.34], [0.1, -0.9, 0.31]]) { const x = o.x + a, z = o.z + b; put('thicket', x, z, H(x, z), s, r); } }
  // Every thicket hides somebody who crouches in it.
  ctx.hides = list.filter(t => t[7] === id.thicket && Math.abs(t[0]) < HALF && Math.abs(t[2]) < HALF).map(t => ({ x: t[0], z: t[2], r: Math.max(1.3, kinds[id.thicket].radius * t[3] * 0.85) }));

  // canopy cover map: darkens ambient light under trees
  { const a = cover, b = new Float32Array(a.length); for (let k = 0; k < 2; k++) for (const [s, d, o] of [[a, b, 1], [b, a, 256]]) for (let i = 0; i < a.length; i++) d[i] = (Math.min(1, s[i]) * 2 + Math.min(1, s[Math.max(0, i - o)]) + Math.min(1, s[Math.min(a.length - 1, i + o)])) / 4; }
  const cu = new Uint8Array(cover.length); for (let i = 0; i < cu.length; i++) cu[i] = clamp(cover[i]) * 255; const coverTex = new THREE.DataTexture(cu, 256, 256, THREE.RedFormat); coverTex.minFilter = coverTex.magFilter = THREE.LinearFilter; coverTex.unpackAlignment = 1; coverTex.needsUpdate = true; U.uCover.value = coverTex;
  const coverAt = (x, z) => cu[clamp(Math.floor((z + HALF) / 8), 0, 255) * 256 + clamp(Math.floor((x + HALF) / 8), 0, 255)] / 255;

  // ---- impostor chunks (static buffers) ----
  const quad = new THREE.PlaneGeometry(2, 2), IC = 256, groups = new Map();
  for (const t of list) { const out = Math.max(Math.abs(t[0]), Math.abs(t[2])) > HALF, S = out ? 768 : IC, k = Math.floor((t[0] + 4608) / S) * 64 + Math.floor((t[2] + 4608) / S) + (out ? 1e5 : 0); let g = groups.get(k); if (!g) groups.set(k, g = []); g.push(t); }
  const instanced = (geo, ib) => { const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const n in geo.attributes) g.setAttribute(n, geo.attributes[n]); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(ib, 4, 4)); return g; };
  for (const g of groups.values()) {
    const a = new Float32Array(g.length * 8); g.forEach((t, i) => { for (let k = 0; k < 8; k++) a[i * 8 + k] = t[k]; });
    const geo = instanced(quad, new THREE.InstancedInterleavedBuffer(a, 8)); geo.instanceCount = g.length; const box = new THREE.Box3(); for (const t of g) box.expandByPoint(nv.set(t[0], t[1], t[2])).expandByPoint(nv.set(t[0], t[1] + 38 * t[3], t[2])); geo.boundingSphere = box.expandByScalar(12).getBoundingSphere(new THREE.Sphere()); geo.boundingBox = box;
    const m = new THREE.Mesh(geo, impMat.main); m.customDepthMaterial = impMat.depth; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; object.add(m);
  }

  // ---- near models (buffers refilled every frame) ----
  const V4 = (a, b, c, d) => new THREE.Vector4(a, b, c, d), sets = [];
  const mkSet = (K, model, cap, lods, shadow) => {
    const ib = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 8), 8); ib.setUsage(THREE.DynamicDrawUsage); const s = { ib, a: ib.array, cap, n: 0, extra: 0, sn: 0, meshes: [], shadow };
    for (const [part, geo] of Object.entries(model)) if (geo) { const g = instanced(geo, ib); g.instanceCount = 0; const m = new THREE.Mesh(g, part === 'leaf' ? M.leaf(lods, K.height, { trans: K.trans, rough: K.name === 'banana' ? 0.42 : 0.55 }) : M.bark(lods, K.height)); m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true;
      if (shadow) { m.castShadow = true; m.customDepthMaterial = part === 'leaf' ? M.leafDepth : M.barkDepth; m.onBeforeShadow = (r, o, c, sc) => { g.instanceCount = sc.right > 150 ? 0 : s.sn; }; m.onAfterShadow = () => { g.instanceCount = 0; }; }
      else m.onBeforeRender = () => { g.instanceCount = mirror.on ? (s.lod ? s.n + s.extra : 0) : s.n; };
      object.add(m); s.meshes.push(m); }
    sets.push(s); return s;
  };
  for (const K of kinds) {
    const a = K.d0, b = K.d1; const c0 = K.tree ? 220 : 700, c1 = K.tree ? 1400 : 2600;
    K.s0 = mkSet(K, K.lods[0], c0, V4(-2, -1, a * 0.92, a * 1.08), false); K.s1 = mkSet(K, K.lods[1], c1, K.tree ? V4(a * 0.92, a * 1.08, b * 0.9, b * 1.06) : V4(a * 0.92, a * 1.08, b * 0.72, b), false); K.s1.lod = 1; K.ss = mkSet(K, K.lods[1], K.tree ? 900 : 900, V4(-2, -1, 1e5, 2e5), true);
  }
  const push = (s, t, d) => { if (s.n >= s.cap) return; s.a.set(t, s.n * 8); s.n++; };

  // ---- undergrowth, generated per 24 m cell when the camera comes near ----
  const LC = 24, cells = new Map();
  const cell = (ci, cj) => {
    const key = ci * 4096 + cj; let c = cells.get(key); if (c) return c; c = []; cells.set(key, c); const r = mulberry(ci * 7919 + cj * 104729 + 17), g = 1.9, m = Math.floor(LC / g);
    const add = (name, x, z, h, s) => c.push([x, h - 0.04, z, s, r() * 6.283, r(), r(), id[name]]);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const x = ci * LC + (i + r()) * g, z = cj * LC + (j + r()) * g, u = r(), w = r(), s = 0.7 + r() * 0.6; if (Math.abs(x) > HALF - 3 || Math.abs(z) > HALF - 3) continue; const rd = F.road(x, z); if (rd < 1.2) continue; const h = H(x, z); if (h < 0.28) continue;
      const pd = pads(x, z), J = jungle(x, z, h) * pd, cv = coverAt(x, z), n = fbm(x / 9 + 40, z / 9), ny = slope(x, z); if (ny < 0.6) continue; const bank = h < 1.6;
      if (rd < 2.6) { if (u < 0.16 * (0.4 + J)) add(w < 0.6 ? 'fernB' : 'fern', x, z, h, s * 0.8); continue; }
      if (J > 0.4) { const alt = h > 140 ? 1 - grove(x, z, h) : 0, edge = smooth(9, 3, rd) + smooth(0.75, 0.3, cv); if (u > smooth(0.34, 0.62, n) * (0.55 + 0.25 * edge) * lerp(1, 0.3, alt)) continue;
        if (alt > 0.5 && w < 0.5) add(w < 0.3 ? 'tea' : 'fern', x, z, h, s * 1.15);
        else if (edge > 0.5 && w < 0.42) add(w < 0.2 ? 'lantana' : w < 0.32 ? 'egrass' : 'sapling', x, z, h, s); else if (w < 0.60) add(w < 0.48 ? 'fern' : 'fernB', x, z, h, s * 1.1); else if (w < 0.72) add('herb', x, z, h, s); else if (w < 0.83) add('saplingB', x, z, h, s); else if (w < 0.93) add('sapling', x, z, h, s); else if (w < 0.955 && ny > 0.9 && rd > 6) add(w < 0.942 ? 'log' : 'logB', x, z, h, 0.8 + s * 0.3); else add('lantana', x, z, h, s); }
      else if (bank ? u < 0.30 : u < 0.55 * smooth(0.60, 0.74, vnoise(x / 26 + 12, z / 26 + 5)) * pd + 0.012 * pd) { if (blocked(x, z, 1.2)) continue; add(bank ? (w < 0.7 ? 'egrass' : 'fern') : w < 0.5 ? 'egrass' : w < 0.85 ? 'lantana' : 'saplingB', x, z, h, s); }
    }
    return c;
  };

  const grass = createGrass(ctx, { atlas, grove, F, jungle, pads, H, coverAt, vnoise, object, q });
  const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), eye = new THREE.Vector3(), info = { trees: list.length, buildMs: 0 };
  let frame = 0;
  const vis = (x, y, z, r) => { const p = fr.planes; for (const k of [0, 1, 5]) { const n = p[k]; if (n.normal.x * x + n.normal.y * y + n.normal.z * z + n.constant < -r) return false; } return true; };
  function classify(t, x, z, y, R, K, shadowR) {
    const dx = t[0] - x, dz = t[2] - z, d = Math.sqrt(dx * dx + dz * dz); if (d > K.d1 * 1.06) return;
    const s = t[3], rad = K.radius * s + 3; if (d < shadowR && K.ss.sn < K.ss.cap) { K.ss.a.set(t, K.ss.sn * 8); K.ss.sn++; }
    if (!vis(t[0], t[1] + K.height * s * 0.5, t[2], Math.max(rad, K.height * s * 0.55 + 2))) return;
    if (d < K.d0 * 1.08) push(K.s0, t); if (d > K.d0 * 0.92) push(K.s1, t); else { const e = K.s1.near || (K.s1.near = []); e.push(t); }
  }
  function update(dt = 0) {
    const cam = ctx.camera; frame++; U.uFrame.value = frame % 64; cam.updateMatrixWorld(); eye.setFromMatrixPosition(cam.matrixWorld); U.uEye.value.copy(eye); U.uNight.value = ctx.sun?.night || 0;
    if (ctx.wind) { U.uTime.value = ctx.wind.time.value; U.uWindDir.value.copy(ctx.wind.dir.value).normalize(); U.uWind.value = ctx.wind.strength.value; } else U.uTime.value += dt;
    fr.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const s of sets) { s.n = 0; s.sn = 0; s.extra = 0; if (s.near) s.near.length = 0; }
    const RT = 156, c0 = clamp(Math.floor((eye.x - RT + HALF) / CH), 0, CN - 1), c1 = clamp(Math.floor((eye.x + RT + HALF) / CH), 0, CN - 1), d0 = clamp(Math.floor((eye.z - RT + HALF) / CH), 0, CN - 1), d1 = clamp(Math.floor((eye.z + RT + HALF) / CH), 0, CN - 1);
    for (let j = d0; j <= d1; j++) for (let i = c0; i <= c1; i++) for (const t of chunks[j * CN + i]) classify(t, eye.x, eye.z, eye.y, 0, kinds[t[7]], 80);
    const RL = 80, a0 = Math.floor((eye.x - RL) / LC), a1 = Math.floor((eye.x + RL) / LC), b0 = Math.floor((eye.z - RL) / LC), b1 = Math.floor((eye.z + RL) / LC); let made = 0;
    for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) { const k = i * 4096 + j; if (!cells.has(k)) { const dd = Math.hypot((i + 0.5) * LC - eye.x, (j + 0.5) * LC - eye.z); if (frame > 2 && made >= 2 && dd > 40) continue; made++; } for (const t of cell(i, j)) classify(t, eye.x, eye.z, eye.y, 0, kinds[t[7]], 26); }
    if (cells.size > 260) for (const [k] of cells) { const i = Math.round(k / 4096), j = k - i * 4096; if (Math.hypot(i * LC - eye.x, j * LC - eye.z) > 220) cells.delete(k); }
    for (const s of sets) { if (s.near) for (const t of s.near) { const n = s.n + s.extra; if (n >= s.cap) break; s.a.set(t, n * 8); s.extra++; } const n = s.shadow ? s.sn : s.n + s.extra; if (n) { s.ib.clearUpdateRanges(); s.ib.addUpdateRange(0, n * 8); s.ib.needsUpdate = true; } for (const m of s.meshes) { m.visible = n > 0; m.geometry.instanceCount = s.shadow ? 0 : s.n; } }
    grass.update(dt, eye, fr);
  }
  info.buildMs = performance.now() - t0; info.kinds = Object.fromEntries(kinds.map((k, i) => [k.name, list.reduce((s, t) => s + (t[7] === i), 0)]));
  return { object, update, coverTex, info };
}
