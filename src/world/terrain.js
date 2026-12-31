// Terrain: baked height maps (tools/bake-terrain.mjs), CPU queries, quadtree LOD mesh.
// Texel centres of every map follow uv = (xz + size/2) / size, so heightAt(), heightTex and the drawn mesh agree.
import * as THREE from 'three';
import { ROADS, BRIDGE, samplePath, WATER_LEVEL } from '../core/layout.js';
import { createTerrainTextures } from './terrain-textures.js';
import { createTerrainMaterials } from './terrain-material.js';

const Q = 32, FINE = 1, K = 132;              // quads per patch side, finest spacing (m), switch distance = K * spacing
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

function sampler(H, N, size) {
  const half = size / 2, f = N / size;
  return (x, z) => {
    const fx = clamp((x + half) * f - .5, 0, N - 1.001), fz = clamp((z + half) * f - .5, 0, N - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * N + i;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + N] * (1 - u) + H[k + N + 1] * u) * v;
  };
}
function tex(data, w, h, format, type, internal, filter = THREE.LinearFilter) {
  const t = new THREE.DataTexture(data, w, h, format, type); t.internalFormat = internal ?? null;
  t.magFilter = t.minFilter = filter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t;
}
let halfLut;
const half = v => { if (!halfLut) { halfLut = new Uint16Array(65537); for (let i = 0; i <= 65536; i++) halfLut[i] = THREE.DataUtils.toHalfFloat(i / 32768 - 1); } return halfLut[((clamp(v, -1, 1) + 1) * 32768) | 0]; };

function normalMap(H, N, size, a, b) {        // rg: normal xz, b: sky visibility, a: curvature or flow
  const d = new Uint16Array(N * N * 4), c2 = 2 * size / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, i0 = i ? k - 1 : k, i1 = i < N - 1 ? k + 1 : k, j0 = j ? k - N : k, j1 = j < N - 1 ? k + N : k;
    const x = (H[i0] - H[i1]) / c2, z = (H[j0] - H[j1]) / c2, l = 1 / Math.sqrt(x * x + z * z + 1);
    d[k * 4] = half(x * l); d[k * 4 + 1] = half(z * l); d[k * 4 + 2] = half(a(k)); d[k * 4 + 3] = half(b(k));
  }
  return tex(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
}

const M = 2048;                                // road map resolution, 1 m
function roadMaps(wet, flow, N) {
  const lat = new Float32Array(M * M * 4), mask = new Uint8Array(M * M * 4);
  for (let k = 0; k < M * M; k++) { lat[k * 4] = lat[k * 4 + 1] = lat[k * 4 + 3] = 60; }
  for (const r of ROADS) {
    const p = samplePath(r.points, 2), reach = 14, tar = r.kind === 'tar' ? 1 : 0; let s = 0;
    for (let q = 0; q < p.length - 1; q++) {
      const [ax, az] = p[q], [bx, bz] = p[q + 1], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1;
      if (r.id === 'north' && Math.abs((az + bz) / 2 - BRIDGE.z) < BRIDGE.length / 2 - 1) { s += L; continue; }
      const i0 = Math.floor(Math.min(ax, bx) - reach + 1024), i1 = Math.ceil(Math.max(ax, bx) + reach + 1024), j0 = Math.floor(Math.min(az, bz) - reach + 1024), j1 = Math.ceil(Math.max(az, bz) + reach + 1024);
      for (let j = Math.max(0, j0); j <= Math.min(M - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(M - 1, i1); i++) {
        const x = i + .5 - 1024 - ax, z = j + .5 - 1024 - az, t = clamp((x * dx + z * dz) / (L * L), 0, 1), d = Math.hypot(x - dx * t, z - dz * t), k = (j * M + i) * 4, c = tar ? 0 : 1;
        if (d >= Math.abs(lat[k + c]) || d > reach) continue;
        lat[k + c] = d * (x * dz - z * dx >= 0 ? 1 : -1);
        if (tar) { lat[k + 3] = d - r.width / 2; const f = (s + t * L) / 9; lat[k + 2] = Math.abs(f - Math.floor(f) - .5) * 2; mask[k + 1] = 255 * clamp((r.width / 2 - d) / 1 + .5, 0, 1); }
        else mask[k] = 255 * clamp((r.width / 2 - d) / 1.2 + .5, 0, 1);
      }
      s += L;
    }
  }
  const ld = new Uint16Array(M * M * 4), sixty = THREE.DataUtils.toHalfFloat(60);
  for (let k = 0; k < ld.length; k++) ld[k] = lat[k] === 60 ? sixty : lat[k] === 0 ? 0 : THREE.DataUtils.toHalfFloat(lat[k]);
  // b, a: bilinear from the baked masks
  const f = N / M; for (let j = 0; j < M; j++) { const fz = clamp((j + .5) * f - .5, 0, N - 1.001), jj = fz | 0, v = fz - jj; for (let i = 0; i < M; i++) { const fx = clamp((i + .5) * f - .5, 0, N - 1.001), ii = fx | 0, u = fx - ii, q = jj * N + ii, k = (j * M + i) * 4, a = (1 - u) * (1 - v), b = u * (1 - v), c = (1 - u) * v, d = u * v;
    mask[k + 2] = wet(q) * a + wet(q + 1) * b + wet(q + N) * c + wet(q + N + 1) * d; mask[k + 3] = flow(q) * a + flow(q + 1) * b + flow(q + N) * c + flow(q + N + 1) * d; } }
  return { mask, road: tex(ld, M, M, THREE.RGBAFormat, THREE.HalfFloatType), maskTex: tex(mask, M, M, THREE.RGBAFormat, THREE.UnsignedByteType) };
}

export async function createTerrain(ctx) {
  const t0 = performance.now(), base = (import.meta.env?.BASE_URL ?? '/') + (ctx.terrainPath ?? 'terrain/'), gl = ctx.renderer.getContext();
  const get = async f => { const r = await fetch(base + f); if (!r.ok) throw new Error('terrain: ' + f + ' ' + r.status); return f.endsWith('json') ? r.json() : r.arrayBuffer(); };
  const [meta, hb, fb, mb, fmb] = await Promise.all(['meta.json', 'height.bin', 'far.bin', 'mask.bin', 'farmask.bin'].map(get));
  const N = meta.res, SIZE = meta.size, FAR = meta.farSize, H = new Float32Array(hb), mk = new Uint8Array(mb), fm = new Uint8Array(fmb), f16 = new Uint16Array(fb), F = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) F[k] = f16[k] * meta.farScale + meta.farOffset;

  // ---- queries ----
  const nearH = sampler(H, N, SIZE), farH = sampler(F, N, FAR);
  const surf = (x, z) => Math.abs(x) < 1023 && Math.abs(z) < 1023 ? nearH(x, z) : farH(x, z);
  // Same triangles as the finest mesh level (1 m, alternating diagonals), so feet and wheels sit exactly on what is drawn.
  const heightAt = (x, z) => {
    const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, b = surf(i + 1, j), c = surf(i, j + 1);
    if ((i + j) & 1) { if (u + v < 1) { const a = surf(i, j); return a + (b - a) * u + (c - a) * v; } const d = surf(i + 1, j + 1); return d + (c - d) * (1 - u) + (b - d) * (1 - v); }
    const a = surf(i, j), d = surf(i + 1, j + 1); return v > u ? a + (d - c) * u + (c - a) * v : a + (b - a) * u + (d - b) * v;
  };
  const normalAt = (x, z, out = new THREE.Vector3()) => { const e = 1; return out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize(); };
  const maps = roadMaps(q => mk[q * 4], q => mk[q * 4 + 1], N), mask = maps.mask, tmp = new THREE.Vector3();
  const surfaceAt = (x, z) => {
    if (heightAt(x, z) < WATER_LEVEL - .04) return 'water';
    const i = clamp(Math.floor(x + 1024), 0, M - 1), j = clamp(Math.floor(z + 1024), 0, M - 1), k = (j * M + i) * 4;
    if (mask[k + 1] > 127) return 'tar'; if (mask[k] > 127) return 'dirt';
    if (normalAt(x, z, tmp).y < .72) return 'rock'; return mask[k + 2] > 140 ? 'mud' : 'grass';
  };

  // ---- textures ----
  const lin = gl.getExtension('OES_texture_float_linear') ? THREE.LinearFilter : THREE.NearestFilter;
  const heightTex = tex(H, N, N, THREE.RedFormat, THREE.FloatType, 'R32F', lin), farHeightTex = tex(F, N, N, THREE.RedFormat, THREE.FloatType, 'R32F', lin);
  const nearNrm = normalMap(H, N, SIZE, k => mk[k * 4 + 2] / 255, k => mk[k * 4 + 3] / 127.5 - 1), farNrm = normalMap(F, N, FAR, k => fm[k * 2] / 255, k => fm[k * 2 + 1] / 255);
  const arrays = createTerrainTextures(ctx.renderer);
  const uniforms = { tH: { value: heightTex }, tHF: { value: farHeightTex }, tN: { value: nearNrm }, tNF: { value: farNrm }, tMask: { value: maps.maskTex }, tRoad: { value: maps.road }, tAlb: { value: arrays.albedo }, tNrm: { value: arrays.normal }, tNoise: { value: arrays.noise }, uLodCam: { value: new THREE.Vector3() }, uK: { value: K } };
  const { material, depthMaterial } = createTerrainMaterials(uniforms);

  // ---- LOD mesh: quadtree of patches that share one grid and morph into the next level ----
  const pts = new Float32Array((Q + 1) ** 2 * 3), nrm = new Float32Array((Q + 1) ** 2 * 3), idx = [];
  for (let j = 0, k = 0; j <= Q; j++) for (let i = 0; i <= Q; i++, k += 3) { pts[k] = i; pts[k + 2] = j; nrm[k + 1] = 1; }
  for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) { const a = j * (Q + 1) + i, b = a + 1, c = a + Q + 1, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pts, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); geo.setIndex(idx); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const levels = Math.log2(FAR / (Q * FINE)), bounds = [];           // min/max height per node, bounds[l] for node size Q*FINE*2^l
  for (let l = 0; l <= levels; l++) { const n = FAR / (Q * FINE * 2 ** l); bounds[l] = new Float32Array(n * n * 2); }
  { const n = FAR / (Q * FINE), B = bounds[0]; for (let i = 0; i < B.length; i += 2) B[i] = 1e9, B[i + 1] = -1e9;
    const put = (x, z, h, m) => { const a0 = Math.floor((x - m + FAR / 2) / (Q * FINE)), a1 = Math.floor((x + m + FAR / 2) / (Q * FINE)), b0 = Math.floor((z - m + FAR / 2) / (Q * FINE)), b1 = Math.floor((z + m + FAR / 2) / (Q * FINE)); for (let b = Math.max(0, b0); b <= Math.min(n - 1, b1); b++) for (let a = Math.max(0, a0); a <= Math.min(n - 1, a1); a++) { const k = (b * n + a) * 2; if (h < B[k]) B[k] = h; if (h > B[k + 1]) B[k + 1] = h; } };
    for (const [D, S, skip] of [[H, SIZE, 0], [F, FAR, 1000]]) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + .5) * S / N - S / 2, z = (j + .5) * S / N - S / 2; if (Math.max(Math.abs(x), Math.abs(z)) >= skip) put(x, z, D[j * N + i], S / N); }
    for (let l = 1; l <= levels; l++) { const n = FAR / (Q * FINE * 2 ** l), A = bounds[l - 1], C = bounds[l]; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let a = 1e9, b = -1e9; for (const q of [0, 1, 2 * n, 2 * n + 1]) { const k = (j * 2 * n * 2 + i * 2 + q) * 2; a = Math.min(a, A[k]); b = Math.max(b, A[k + 1]); } C[(j * n + i) * 2] = a; C[(j * n + i) * 2 + 1] = b; } }
  }
  const object = new THREE.Group(); object.name = 'terrain'; object.matrixAutoUpdate = false;
  const pool = [], cam = uniforms.uLodCam.value; let used = 0;
  const patch = () => { const m = new THREE.Mesh(geo, material); m.customDepthMaterial = depthMaterial; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.boundingSphere = new THREE.Sphere(); m.raycast = () => {}; object.add(m); pool.push(m); return m; };
  function visit(l, i, j) {
    const s = Q * FINE * 2 ** l, n = FAR / s, x = i * s - FAR / 2, z = j * s - FAR / 2, k = (j * n + i) * 2, lo = bounds[l][k], hi = bounds[l][k + 1];
    if (l > 0) { const dx = Math.max(x - cam.x, 0, cam.x - x - s), dz = Math.max(z - cam.z, 0, cam.z - z - s), dy = Math.max(lo - cam.y, 0, cam.y - hi);
      if (dx * dx + dy * dy + dz * dz < (K * FINE * 2 ** (l - 1)) ** 2) { for (let q = 0; q < 4; q++) visit(l - 1, i * 2 + (q & 1), j * 2 + (q >> 1)); return; } }
    const m = pool[used] ?? patch(), c = FINE * 2 ** l; used++; m.visible = true;
    m.matrix.makeScale(c, c, c).setPosition(x, 0, z); m.matrixWorld.copy(m.matrix); m.matrixWorldNeedsUpdate = true;
    m.boundingSphere.center.set(Q / 2, (lo + hi) / 2 / c, Q / 2); m.boundingSphere.radius = Math.hypot(Q * .7072, (hi - lo) / 2 / c + .01);
  }
  const p = new THREE.Vector3(); let last = null;
  function update() {
    ctx.camera.getWorldPosition(p); if (last && last.distanceToSquared(p) < .04) return; (last ??= new THREE.Vector3()).copy(p);
    cam.copy(p); used = 0; visit(levels, 0, 0); for (let i = used; i < pool.length; i++) pool[i].visible = false;
  }
  update();
  return { object, heightAt, normalAt, surfaceAt, heightTex, maskTex: maps.maskTex, farHeightTex, normalTex: nearNrm, farSize: FAR, material,
    uvFor: (x, z, out = new THREE.Vector2()) => out.set((x + 1024) / 2048, (z + 1024) / 2048), update, loadMs: performance.now() - t0, stats: () => ({ patches: used, trianglesAllAround: used * Q * Q * 2 }) };
}
