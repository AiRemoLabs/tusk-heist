// Bakes the terrain: node tools/bake-terrain.mjs [--quick] [--preview file.png]
// Output (public/terrain): height.bin  Float32  1025² heights, metres (2048 m square)
//                          far.bin     Uint16   1025² heights over 8192 m, see meta.farScale/farOffset
//                          mask.bin    RGBA8    1025²: riverbank wetness, flow, sky visibility, curvature
//                          farmask.bin RG8      1025²: sky visibility, flow for the far map
// Texel i sits at -size/2 + (i + 0.5) * size / 1025, so that uv = (xz + size/2) / size is exact in a shader.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WORLD_SIZE, HEIGHT_RES, WATER_LEVEL, PLACES, RIVER, LAKE, FALLS, HAIRPINS, ROADS, BRIDGE, samplePath, rng } from '../src/core/layout.js';

const quick = process.argv.includes('--quick');
const pv = process.argv.indexOf('--preview');
const oa = process.argv.indexOf('--out');           // bake somewhere else first, check it, then copy
const OUT = oa > 0 ? process.argv[oa + 1] : path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/terrain');
const N = HEIGHT_RES, FAR = 8192, CN = WORLD_SIZE / N, CF = FAR / N;
const T0 = Date.now(), log = m => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s] ${m}`);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const pos = (i, size) => -size / 2 + (i + 0.5) * size / N;

// ---------- noise ----------
const PERM = new Uint8Array(512), GX = new Float32Array(256), GZ = new Float32Array(256);
{ const r = rng(90210), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  for (let i = 0; i < 256; i++) { const a = r() * 6.2831853; GX[i] = Math.cos(a) * 1.42; GZ[i] = Math.sin(a) * 1.42; } }
function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, X = xi & 255, Z = zi & 255;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = PERM[PERM[X] + Z], b = PERM[PERM[X + 1] + Z], c = PERM[PERM[X] + Z + 1], d = PERM[PERM[X + 1] + Z + 1];
  const n0 = GX[a] * fx + GZ[a] * fz, n1 = GX[b] * (fx - 1) + GZ[b] * fz, n2 = GX[c] * fx + GZ[c] * (fz - 1), n3 = GX[d] * (fx - 1) + GZ[d] * (fz - 1);
  return (n0 + (n1 - n0) * u) + ((n2 + (n3 - n2) * u) - (n0 + (n1 - n0) * u)) * v;
}
const fbm = (x, z, o) => { let a = .5, s = 0; for (let i = 0; i < o; i++) { s += a * noise(x, z); [x, z] = [x * 1.6 + z * 1.2 + 7.1, z * 1.6 - x * 1.2 + 3.7]; a *= .5; } return s; };
function ridged(x, z, o) { let a = .5, s = 0, w = 1; for (let i = 0; i < o; i++) { let n = 1 - Math.abs(noise(x, z)) * 1.5; if (n < 0) n = 0; n *= n; n *= w; w = clamp(n * 1.7, 0, 1); s += a * n;
  const nx = x * 1.62 + z * 1.18 + 5.3; z = z * 1.62 - x * 1.18 + 1.9; x = nx; a *= .5; } return s; }

// ---------- map helpers ----------
const river = samplePath([[-4600, 420], [-3600, 260], [-2700, 420], [-1900, 170], [-1400, 40], ...RIVER.points], 4);
function segDist(map, pathPts, reach, size, cb) {    // calls cb(index, distance, segment, t) for each cell near a path
  const c = size / N;
  for (let s = 0; s < pathPts.length - 1; s++) {
    const [ax, az] = pathPts[s], [bx, bz] = pathPts[s + 1], dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach + size / 2) / c)), i1 = Math.min(N - 1, Math.ceil((Math.max(ax, bx) + reach + size / 2) / c));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - reach + size / 2) / c)), j1 = Math.min(N - 1, Math.ceil((Math.max(az, bz) + reach + size / 2) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = pos(i, size), z = pos(j, size), t = clamp(((x - ax) * dx + (z - az) * dz) / L, 0, 1);
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < reach) cb(j * N + i, d, s, t);
    }
  }
}
const field = (pts, reach, size) => { const D = new Float32Array(N * N).fill(1e9); segDist(null, pts, reach, size, (k, d) => { if (d < D[k]) D[k] = d; }); return D; };
const bil = (H, size, x, z) => {
  const fx = clamp((x + size / 2) / size * N - .5, 0, N - 1.001), fz = clamp((z + size / 2) / size * N - .5, 0, N - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * N + i;
  return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + N] * (1 - u) + H[k + N + 1] * u) * v;
};
function bicubic(H, size, x, z) {
  const fx = clamp((x + size / 2) / size * N - .5, 1, N - 3), fz = clamp((z + size / 2) / size * N - .5, 1, N - 3), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
  const c = (a, b, c, d, t) => b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const r = q => { const k = (j + q) * N + i; return c(H[k - 1], H[k], H[k + 1], H[k + 2], u); };
  return c(r(-1), r(0), r(1), r(2), v);
}

// ---------- roads: anchors and rough profile ----------
const roads = ROADS.map(r => {
  const p = samplePath(r.points, 2), s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return { ...r, p, s, h: new Float64Array(p.length), a: new Float64Array(p.length).fill(NaN), max: r.stacked ? .125 : r.trail ? .185 : r.kind === 'tar' ? .115 : .16 };
});
const road = id => roads.find(r => r.id === id);
const onBridge = (x, z, m = 0) => Math.abs(x - BRIDGE.x) < 25 && Math.abs(z - BRIDGE.z) < BRIDGE.length / 2 + m;
for (const r of roads) r.p.forEach(([x, z], i) => {
  for (const k in PLACES) { const q = PLACES[k]; if (Math.hypot(x - q.x, z - q.z) < q.r + 3) r.a[i] = q.y; }
  if (r.id === 'north' && onBridge(x, z, 7)) r.a[i] = BRIDGE.y;
});
function profile(r, natural) {
  const { s, a, h } = r, n = s.length;
  // Forest tracks start and end at the height of the road they join.
  if (r.trail) for (const o of roads.slice(0, roads.indexOf(r))) for (const [f, t] of [[0, 1], [n - 1, -1]]) { const near = i => { let b = 0, bd = 1e9; o.p.forEach(([x, z], q) => { const d = Math.hypot(x - r.p[i][0], z - r.p[i][1]); if (d < bd) bd = d, b = q; }); return [bd, b]; }; if (near(f)[0] < 6) for (let i = f; near(i)[0] < o.width / 2 + 1.5 && Math.abs(i - f) < 12; i += t) a[i] = o.h[near(i)[1]]; }
  if (r.id === 'ghat') { const nr = road('north'); let b = 0, bd = 1e9; nr.p.forEach(([x, z], i) => { const d = Math.hypot(x - r.p[0][0], z - r.p[0][1]); if (d < bd) bd = d, b = i; }); for (let i = 0; i < 4; i++) a[i] = nr.h[b]; }
  const lo = new Float64Array(n).fill(-1e9), hi = new Float64Array(n).fill(1e9), g = r.max;
  for (let i = 0; i < n; i++) if (!isNaN(a[i])) lo[i] = hi[i] = a[i];
  for (let i = 1; i < n; i++) { const d = g * (s[i] - s[i - 1]); hi[i] = Math.min(hi[i], hi[i - 1] + d); lo[i] = Math.max(lo[i], lo[i - 1] - d); }
  for (let i = n - 2; i >= 0; i--) { const d = g * (s[i + 1] - s[i]); hi[i] = Math.min(hi[i], hi[i + 1] + d); lo[i] = Math.max(lo[i], lo[i + 1] - d); }
  let t = r.p.map(([x, z]) => Math.max(natural(x, z), 3.2));
  for (let it = 0; it < 6; it++) {
    for (let q = 0; q < 60; q++) { const o = t.slice(); for (let i = 1; i < n - 1; i++) t[i] = (o[i - 1] + 2 * o[i] + o[i + 1]) / 4; }
    for (let i = 0; i < n; i++) t[i] = clamp(t[i], lo[i], hi[i]);
    const u = t.slice(), v = t.slice();
    for (let i = 1; i < n; i++) { const d = g * (s[i] - s[i - 1]); u[i] = Math.min(u[i], u[i - 1] + d); v[i] = Math.max(v[i], v[i - 1] - d); }
    for (let i = n - 2; i >= 0; i--) { const d = g * (s[i + 1] - s[i]); u[i] = Math.min(u[i], u[i + 1] + d); v[i] = Math.max(v[i], v[i + 1] - d); }
    for (let i = 0; i < n; i++) t[i] = (u[i] + v[i]) / 2;
  }
  // short vertical curves at the joins with pads
  for (let q = 0; q < 12; q++) { const o = t.slice(); for (let i = 1; i < n - 1; i++) if (isNaN(a[i])) t[i] = (o[i - 1] + 2 * o[i] + o[i + 1]) / 4; }
  for (let i = 0; i < n; i++) h[i] = t[i];
}
const linear = r => { const { s, a, h } = r, k = []; a.forEach((v, i) => { if (!isNaN(v)) k.push(i); });
  for (let i = 0; i < h.length; i++) { let b = k.find(q => q >= i), c = k.findLast(q => q <= i); b ??= c; c ??= b; h[i] = b === c ? a[b] : mix(a[c], a[b], (s[i] - s[c]) / (s[b] - s[c])); } };

// ---------- 1. macro shape ----------
// [azimuth from east, clockwise on the map (degrees: 90 = south, 270 = north), ridge height, start radius, ramp]
const RING = [[0, 120, 980, 420], [35, 60, 1150, 700], [70, 40, 1250, 900], [110, 34, 1300, 900], [140, 12, 1500, 1500], [158, 4, 1800, 1500], [172, 8, 1200, 900], [186, 200, 820, 520], [205, 360, 640, 460], [235, 400, 640, 430], [270, 420, 690, 400], [300, 400, 640, 430], [322, 360, 640, 420], [342, 240, 800, 380], [360, 120, 980, 420]];
function ring(x, z) {
  let a = Math.atan2(z, x) * 180 / Math.PI; if (a < 0) a += 360;
  let i = 0; while (a > RING[i + 1][0]) i++;
  const t = sstep(0, 1, (a - RING[i][0]) / (RING[i + 1][0] - RING[i][0])), q = j => mix(RING[i][j], RING[i + 1][j], t);
  const d = Math.hypot(x, z);
  return .84 * q(1) * (sstep(0, 1, (d - q(2)) / q(3)) + .35 * sstep(1500, 3800, d) * (q(1) > 100 ? 1 : .4));
}
function macro(x, z) {
  const wx = x + 170 * fbm(x / 700 + 3.1, z / 700 + 8.2, 4), wz = z + 170 * fbm(x / 700 + 41.7, z / 700 - 5.4, 4);
  const A = ring(x + (wx - x) * .7, z + (wz - z) * .7);
  const R = ridged(wx / 620 + 11.3, wz / 620 + 2.9, 6), R2 = ridged(wx / 290 - 4.1, wz / 290 + 17.7, 5);
  const low = 9.5 + 15 * fbm(x / 380 + 9, z / 380, 2) + 5 * fbm(x / 130, z / 130 + 5, 3) + 26 * sstep(.05, .6, noise(x / 520 + 3.3, z / 520 + 7.7)) * sstep(500, 1000, z + .3 * Math.abs(x));
  const forest = sstep(170, -260, z + 110 * fbm(x / 500, z / 500 + 20, 2)) * sstep(-3000, -900, x);
  const south = sstep(1000, 2200, z) * sstep(-3500, -500, x);
  return low + forest * (10 + 118 * R2 * R2 * 1.5 + 34 * R) + south * 75 * ridged(wx / 900, wz / 900, 4) + A * (.24 + 1.0 * R);
}
// The high ranges: one connected main ridge around the valley (x, z, crest height), side spurs, and long parallel ranges behind it.
const SPINES = [
  [[-2300, -330, 210], [-1750, -200, 250], [-1330, -290, 215], [-1060, -380, 285], [-850, -590, 335], [-640, -840, 262], [-360, -985, 238], [-60, -1040, 322], [240, -960, 246], [480, -835, 352], [730, -760, 268], [930, -560, 305], [1120, -330, 205], [1330, -120, 165], [1650, 60, 130], [2050, 330, 150]],
  [[-850, -590, 335], [-790, -400, 190], [-800, -230, 95]], [[-360, -985, 238], [-300, -760, 165], [-250, -560, 70]],
  [[480, -835, 352], [350, -640, 175], [250, -540, 80]], [[930, -560, 305], [840, -380, 160], [820, -250, 60]], [[240, -960, 246], [130, -760, 150], [110, -640, 75]], [[-1060, -380, 285], [-1010, -200, 140], [-1040, -80, 60]],
];
const smax = (a, b, k) => { const h = clamp(.5 + .5 * (a - b) / k, 0, 1); return mix(b, a, h) + k * h * (1 - h); };
function massif(x, z) {
  const px = x + 95 * fbm(x / 430 + 5.1, z / 430 - 2.2, 4) + 26 * fbm(x / 120, z / 120 + 9, 3), pz = z + 95 * fbm(x / 430 - 8.3, z / 430 + 6.6, 4) + 26 * fbm(x / 120 + 4, z / 120 - 3, 3);
  let M = 0;
  SPINES.forEach((sp, q) => { let bd = 1e9, bh = 0, bs = 0;
    for (let i = 0; i < sp.length - 1; i++) { const [ax, az, ah] = sp[i], [bx, bz, bH] = sp[i + 1], dx = bx - ax, dz = bz - az, t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1), d = Math.hypot(px - ax - dx * t, pz - az - dz * t); if (d < bd) bd = d, bh = mix(ah, bH, t * t * (3 - 2 * t)), bs = (px - ax) * dz - (pz - az) * dx; }
    const back = q === 0 && bs > 0, w = q ? 78 + bh * .22 : (back ? 330 : 205) * (1 + .35 * noise(x / 520 + 7, z / 520)), t = bd / w;
    const h = bh * (1 + .13 * noise(x / 310 + 2, z / 310 + 8)) / (1 + Math.pow(t, back ? 2.0 : 2.5));      // rounded crest, steep scarp to the valley, long slope behind
    M = smax(M, h, q ? 26 : 30); });
  // ranges behind follow the arc of the valley, so skylines overlap as long lines instead of single peaks
  const d = Math.hypot(x, z), a = Math.atan2(x, -z), u = a * 1.75 + .35 * fbm(x / 1500, z / 1500, 3), v = d / 1180 + .55 * fbm(x / 1700 + 3, z / 1700, 4), n = noise(u * .8 + 4.4, v * 1.5 + 1.7), n2 = noise(u * 1.9 + 9.2, v * 2.7 + 5.2);
  const crest = 1 - Math.sqrt(n * n + .012) * 1.75, crest2 = 1 - Math.sqrt(n2 * n2 + .02) * 1.7, A = ring(x, z);
  const f = A * sstep(1150, 2000, d) * (.34 + .78 * Math.max(0, crest) + .26 * Math.max(0, crest2) * (1 - .4 * crest)) * (1 + .22 * noise(x / 900, z / 900 + 4));
  return smax(M, f, 60) - 15;
}
function macroNew(x, z) {
  const wx = x + 170 * fbm(x / 700 + 3.1, z / 700 + 8.2, 4), wz = z + 170 * fbm(x / 700 + 41.7, z / 700 - 5.4, 4), R = ridged(wx / 620 + 11.3, wz / 620 + 2.9, 5), R2 = ridged(wx / 290 - 4.1, wz / 290 + 17.7, 5);
  const low = 9.5 + 15 * fbm(x / 380 + 9, z / 380, 2) + 5 * fbm(x / 130, z / 130 + 5, 3) + 26 * sstep(.05, .6, noise(x / 520 + 3.3, z / 520 + 7.7)) * sstep(500, 1000, z + .3 * Math.abs(x));
  const M = Math.max(0, massif(x, z)), forest = sstep(170, -260, z + 110 * fbm(x / 500, z / 500 + 20, 2)) * sstep(-3000, -900, x), south = sstep(1000, 2200, z) * sstep(-3500, -500, x), hill = sstep(150, 20, M);
  // spurs run down the flanks but die out towards the crest, which stays broad
  return low + forest * hill * (10 + 118 * R2 * R2 * 1.5 + 34 * R) + south * 75 * ridged(wx / 900, wz / 900, 4) + M + 46 * (R2 - .42) * sstep(20, 90, M) * sstep(330, 170, M);
}
// pull the land towards places and roads so valleys lead there
roads.forEach(linear);
function shape(H, size) {
  const W = new Float32Array(N * N), Y = new Float32Array(N * N), D = new Float32Array(N * N).fill(1e9), Hr = new Float32Array(N * N);
  for (const r of roads) if (!r.trail) segDist(null, r.p, 260, size, (k, d, s, t) => { d /= r.id === 'ghat' || r.id === 'grove' ? .62 : 1; if (d < D[k]) D[k] = d, Hr[k] = mix(r.h[s], r.h[s + 1], t); });
  for (let k = 0; k < N * N; k++) if (D[k] < 400) { const w = .92 * Math.exp(-((D[k] / 62) ** 2)); W[k] += w; Y[k] += w * Hr[k]; }
  for (const q of Object.values(PLACES)) for (let j = 0; j < N; j++) { const z = pos(j, size); if (Math.abs(z - q.z) > 600) continue; for (let i = 0; i < N; i++) { const d = Math.hypot(pos(i, size) - q.x, z - q.z); if (d > 600) continue;
    const w = 3 * Math.exp(-((d / (q.r + 45)) ** 4)); W[j * N + i] += w; Y[j * N + i] += w * q.y; } }
  for (let k = 0; k < N * N; k++) if (W[k] > 0) H[k] = mix(H[k], Y[k] / W[k], 1 - Math.exp(-W[k] * 1.6));
  // broad flood plain
  const R = field(river, 420, size);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, x = pos(i, size), z = pos(j, size), d = Math.min(R[k], Math.max(0, Math.hypot(x - LAKE.x, z - LAKE.z) - LAKE.r + 15));
    if (d < 420) { const lim = 2 + Math.max(0, d - 15) * .16 + (Math.max(0, d - 15) / 34) ** 2; if (H[k] > lim * .6) H[k] = mix(H[k], lim * .6 + (H[k] - lim * .6) / (1 + (H[k] - lim * .6) / (lim * .8 + .01)), sstep(420, 200, d)); } }
}

// ---------- 2. gullies that follow the slope ----------
function gullies(H, size, scale, octaves, amp) {
  const c = size / N, out = Float32Array.from(H), S = Float32Array.from(H);
  for (let q = 0; q < 6; q++) blur(S);
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i; let sx = (S[k + 1] - S[k - 1]) / (2 * c), sz = (S[k + N] - S[k - N]) / (2 * c); const sl = Math.hypot(sx, sz);
    const w = sstep(.12, .55, sl); if (w === 0) continue;
    const x = pos(i, size), z = pos(j, size); let f = 1 / scale, a = amp, sum = 0;
    for (let o = 0; o < octaves; o++) {
      const L = Math.hypot(sx, sz) + 1e-6, ox = -sz / L, oz = sx / L, px = x * f + o * 17.3, pz = z * f - o * 9.1, ix = Math.floor(px), iz = Math.floor(pz);
      let vc = 0, vs = 0, wt = 0;
      for (let b = -1; b <= 1; b++) for (let e = -1; e <= 1; e++) {
        const h = PERM[PERM[(ix + e) & 255] + ((iz + b) & 255)], rx = px - ix - e - .5 - GX[h] * .32, rz = pz - iz - b - .5 - GZ[h] * .32, g = Math.exp(-2.2 * (rx * rx + rz * rz)), ph = (rx * ox + rz * oz) * 6.2831853 * .9;
        vc += g * Math.cos(ph); vs += g * Math.sin(ph); wt += g;
      }
      vc /= wt; vs /= wt; sum += a * (vc - .25);
      sx -= a * f * vs * ox * 4; sz -= a * f * vs * oz * 4;                // smaller gullies branch off the bigger ones
      f *= 2.03; a *= .5;
    }
    out[k] = H[k] + sum * w;
  }
  return out;
}
function blur(H) { const o = Float32Array.from(H); for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; H[k] = (o[k] * 4 + (o[k - 1] + o[k + 1] + o[k - N] + o[k + N]) * 2 + o[k - N - 1] + o[k - N + 1] + o[k + N - 1] + o[k + N + 1]) / 16; } }

// ---------- 3. hydraulic erosion ----------
const flowSum = new Float32Array(N * N), sedSum = new Float32Array(N * N);
function erode(H, size, drops, P, record, seed) {
  const c = size / N, R = rng(seed), rad = P.radius, off = [], wgt = [];
  let ws = 0; for (let b = -rad; b <= rad; b++) for (let a = -rad; a <= rad; a++) { const d = Math.hypot(a, b); if (d < rad) { off.push(b * N + a); wgt.push(rad - d); ws += rad - d; } }
  for (let i = 0; i < wgt.length; i++) wgt[i] /= ws;
  const O = Int32Array.from(off), W = Float32Array.from(wgt), n = O.length, m = rad + 1, ic = 1 / c;
  for (let i = 0; i < N * N; i++) H[i] *= ic;             // work in cell units, so slope = height difference
  for (let q = 0; q < drops; q++) {
    let x = m + R() * (N - 2 * m - 1), z = m + R() * (N - 2 * m - 1), dx = 0, dz = 0, v = 1, w = 1, sed = 0;
    for (let l = 0; l < P.life; l++) {
      const i = x | 0, j = z | 0, k = j * N + i, u = x - i, t = z - j, a = H[k], b = H[k + 1], d = H[k + N], e = H[k + N + 1];
      const gx = (b - a) * (1 - t) + (e - d) * t, gz = (d - a) * (1 - u) + (e - b) * u, h = (a * (1 - u) + b * u) * (1 - t) + (d * (1 - u) + e * u) * t;
      dx = dx * P.inertia - gx * (1 - P.inertia); dz = dz * P.inertia - gz * (1 - P.inertia);
      const L = Math.sqrt(dx * dx + dz * dz); if (L < 1e-7) break; dx /= L; dz /= L;
      const nx = x + dx, nz = z + dz; if (nx < m || nz < m || nx >= N - m - 1 || nz >= N - m - 1) break;
      const i2 = nx | 0, j2 = nz | 0, k2 = j2 * N + i2, u2 = nx - i2, t2 = nz - j2;
      const h2 = (H[k2] * (1 - u2) + H[k2 + 1] * u2) * (1 - t2) + (H[k2 + N] * (1 - u2) + H[k2 + N + 1] * u2) * t2, dh = h2 - h;
      const cap = Math.max(-dh, P.minSlope) * v * w * P.capacity;
      if (record) flowSum[k] += w;
      if (sed > cap || dh > 0) {
        const dep = dh > 0 ? Math.min(dh, sed) : (sed - cap) * P.deposit; sed -= dep;
        H[k] += dep * (1 - u) * (1 - t); H[k + 1] += dep * u * (1 - t); H[k + N] += dep * (1 - u) * t; H[k + N + 1] += dep * u * t;
        if (record) sedSum[k] += dep;
      } else {
        const er = Math.min((cap - sed) * P.erode, -dh);
        for (let y = 0; y < n; y++) H[k + O[y]] -= er * W[y];
        sed += er;
      }
      v = Math.sqrt(Math.max(0, v * v - dh * P.gravity)); if (v > 7) v = 7;
      w *= 1 - P.evaporate; x = nx; z = nz;
    }
  }
  for (let i = 0; i < N * N; i++) H[i] *= c;
}
const steep = new Float32Array(N * N);   // softer and harder rock: the limit varies by place
function talus(H, size, tan, iters) {
  const c = size / N, nb = [[1, 1], [N, 1], [N + 1, Math.SQRT2], [N - 1, Math.SQRT2]];
  for (let q = 0; q < iters; q++) for (const [o, l] of nb) { const T = tan * c * l; for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i, d = H[k] - H[k + o], m = T * steep[k]; if (d > m) { const e = (d - m) * .25; H[k] -= e; H[k + o] += e; } else if (d < -m) { const e = (d + m) * .25; H[k] -= e; H[k + o] += e; } } }
}
const PF = { radius: 3, life: 60, inertia: .08, minSlope: .008, capacity: .28, deposit: .25, erode: .22, gravity: 3, evaporate: .015 };
const PN = { radius: 3, life: 90, inertia: .1, minSlope: .008, capacity: .2, deposit: .22, erode: .2, gravity: 3, evaporate: .012 };
// Granite faces: only a few stretches of the scarp are sheer, the rest is forested slope at a gentler limit.
const face = (x, z) => sstep(.16, .34, noise(x / 420 + 1.2, z / 420 + 6.4) + .25 * noise(x / 110, z / 110));
function sheer(H) {
  const r = 80, A = Float32Array.from(H), B = new Float32Array(N * N);      // height of the crest above each point: a wide maximum, then smoothed
  for (let q = 0; q < 2; q++) { const o = q ? N : 1, s = q ? A : H, T = q ? B : A; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const c = q ? j : i, k = j * N + i; let m = 0; for (let d = -r; d <= r; d += 4) { const e = c + d; if (e >= 0 && e < N) { const v = s[k + d * o]; if (v > m) m = v; } } T[k] = m; } }
  for (let q = 0; q < 40; q++) blur(B);
  each2(WORLD_SIZE, (k, x, z) => { const top = B[k], f = face(x, z) * sstep(215, 290, top); if (f <= 0 || H[k] < 120) return; const t = clamp((H[k] - 120) / (top - 120), 0, 1), q = t * .45 + .55 * sstep(.25, .75, t); H[k] = mix(H[k], Math.max(H[k], 120) - (t - q) * (top - 120), f); });
}
// Broad rounded tops: smooth convex high ground, leave valleys and faces alone.
function summits(H, passes, reps) { for (let r = 0; r < reps; r++) { const S = Float32Array.from(H); for (let q = 0; q < passes; q++) blur(S); for (let k = 0; k < N * N; k++) { const w = sstep(150, 225, H[k]) * sstep(-1, 3, H[k] - S[k]) * .9; H[k] = mix(H[k], S[k], w); } } }
const DROPS = quick ? 150000 : 1800000;
function build(MACRO, v2) {
let far = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) far[j * N + i] = MACRO(pos(i, FAR), pos(j, FAR));
shape(far, FAR);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) steep[j * N + i] = v2 ? .66 + 1.5 * face(pos(i, FAR), pos(j, FAR)) : .8 + 1.1 * sstep(-.3, .5, fbm(pos(i, FAR) / 170, pos(j, FAR) / 170, 4));
far = gullies(far, FAR, v2 ? 400 : 330, 5, v2 ? 46 : 60);
erode(far, FAR, quick ? 60000 : 1600000, PF, false, 5); talus(far, FAR, 1.0, v2 ? 16 : 10); if (v2) summits(far, 2, 1);
log('far map eroded');

let H = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = pos(i, WORLD_SIZE), z = pos(j, WORLD_SIZE), h = bicubic(far, FAR, x, z), m = sstep(12, 90, h);
  const rx = x + 14 * noise(x / 60, z / 60), rz = z + 14 * noise(x / 60 + 9, z / 60 + 4);
  H[j * N + i] = h + m * ((15 + (v2 ? -4 : 16) * sstep(110, 240, h)) * (ridged(rx / 95 + 3, rz / 95, 6) - .45)) + (.35 + m) * 1.1 * fbm(x / 26, z / 26, 4); }
H = gullies(H, WORLD_SIZE, v2 ? 96 : 82, 5, v2 ? 13 : 17); if (v2) sheer(H);
erode(H, WORLD_SIZE, DROPS, PN, !v2, 11);
log(`near map: ${DROPS} droplets`);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) steep[j * N + i] = (v2 ? .78 + 1.7 * face(pos(i, WORLD_SIZE), pos(j, WORLD_SIZE)) : .85) + (v2 ? .25 : 1.0) * sstep(-.3, .45, fbm(pos(i, WORLD_SIZE) / 60, pos(j, WORLD_SIZE) / 60, 4));
talus(H, WORLD_SIZE, 1.15, v2 ? 22 : 9); if (v2) summits(H, 14, 2);
return { far, H }; }
const v1 = build(macro, false), v2 = build(macroNew, true);
log('two passes built');
// The valley floor and foothills come from the first pass, so places, roads and river keep their ground. The heights come from the second.
let far = v2.far, H = v2.H;
{ const S = Float32Array.from(v1.H), S2 = Float32Array.from(v2.H), w = new Float32Array(N * N), RP = new Float32Array(N * N).fill(1e9); for (let q = 0; q < 60; q++) { blur(S); blur(S2); }
  for (const r of roads) if (!r.trail) segDist(null, r.p, 260, WORLD_SIZE, (k, d) => { if (d < RP[k]) RP[k] = d; });
  each2(WORLD_SIZE, (k, x, z) => { let near = RP[k]; for (const q of Object.values(PLACES)) near = Math.min(near, Math.hypot(x - q.x, z - q.z) - q.r);
    // old hollows in the back country must not notch the main ridge
    const s0 = Math.max(sstep(82, 128, S[k]), sstep(40, 110, S2[k] - S[k]) * sstep(110, 210, near)); w[k] = s0; H[k] = mix(v1.H[k], H[k], s0); });
  const B = Float32Array.from(H); erode(B, WORLD_SIZE, quick ? 60000 : 500000, PN, false, 23); for (let k = 0; k < N * N; k++) H[k] = mix(H[k], B[k], sstep(0, .25, w[k])); }

const PRE = Float32Array.from(H);
// ---------- 4. places, roads, water ----------
const smin = (a, b, k) => { const h = clamp(.5 + .5 * (b - a) / k, 0, 1); return mix(b, a, h) - k * h * (1 - h); };
const each = f => { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) f(j * N + i, pos(i, WORLD_SIZE), pos(j, WORLD_SIZE)); };
const RD = field(river, 200, WORLD_SIZE), wet = new Float32Array(N * N);         // e = metres outside the waterline
const lakeR = (x, z) => { const a = Math.atan2(z - LAKE.z, x - LAKE.x); return LAKE.r * (1 + .045 * Math.sin(a * 3 + 1) + .035 * Math.sin(a * 5 + 2.2) + .02 * Math.sin(a * 11)) - 8; };
const shore = (k, x, z) => { const er = RD[k] - RIVER.width / 2 * (1 + .12 * noise(x / 45, z / 45)), el = Math.hypot(x - LAKE.x, z - LAKE.z) - lakeR(x, z); return [smin(er, el, 14), er, el]; };
function water(final) {
  each((k, x, z) => {
    const [e, er, el] = shore(k, x, z); wet[k] = e; if (e > 170) return;
    const ford = 1 - sstep(RIVER.ford.r * .75, RIVER.ford.r * 2, Math.hypot(x - RIVER.ford.x, z - RIVER.ford.z));
    if (e > 0) {
      const st = mix(.17 + .5 * sstep(.05, .5, noise(x / 85 + 30, z / 85)), .1, ford), bridge = onBridge(x, z, 30) && Math.abs(x - BRIDGE.x) < 40;
      const up = .02 + e * st + (e / 20) ** 2 * (1 - ford * .7);
      if (!final && !bridge) H[k] = smin(H[k], Math.max(up, 0), Math.min(2, e * .1));
      H[k] = Math.max(H[k], Math.min(1.7, .02 + e * .11));
    } else {
      const wr = clamp(-er / (RIVER.width / 2), 0, 1), dr = mix(RIVER.depth * (1 - (1 - wr) ** 1.9), Math.min(RIVER.ford.depth, RIVER.depth * (1 - (1 - wr) ** 1.9)), ford);
      const dl = el < 0 ? LAKE.depth * sstep(0, 95, -el) + .0 : 0;
      const bed = -Math.max(dr, dl, .02 + Math.min(.5, -e * .08)) + (1 - ford) * .22 * noise(x / 7, z / 7) * clamp(-e / 5, 0, 1);
      H[k] = Math.min(bed, -.01);
    }
  });
}
// The waterfall: a round pool under a cliff, the stream above it and the gorge that leads to the river. e = metres outside the waterline.
function falls(final) {
  const F = FALLS, Q = F.pool, ch = samplePath(F.channel, 3), st = samplePath(F.stream, 2), sd = (p, x, z) => { let b = [1e9, 0], l = 0; for (let i = 1; i < p.length; i++) { const [ax, az] = p[i - 1], dx = p[i][0] - ax, dz = p[i][1] - az, L = Math.hypot(dx, dz), t = clamp(((x - ax) * dx + (z - az) * dz) / (L * L), 0, 1), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < b[0]) b = [d, l + t * L]; l += L; } return b; };
  each((k, x, z) => {
    if (Math.abs(x - Q.x) > 110 || z < Q.z - 130 || z > 200) return;
    const dp = Math.hypot(x - Q.x, z - Q.z), inRiver = RD[k] < RIVER.width / 2 * 1.12, ep = dp - Q.r * (1 + .07 * noise(x / 9, z / 9)), ec = sd(ch, x, z)[0] - F.half * (1 + .25 * noise(x / 14, z / 14)), e = smin(ep, ec, 5); wet[k] = Math.min(wet[k], e); if (e > 75 || (inRiver && e > 0)) return;
    const back = clamp((Q.z - z) / Math.max(dp, 1), -1, 1), wall = sstep(.12, .62, back);
    if (e <= 0) { const bed = -Math.max(Math.min(Q.depth, Q.depth * (1 - Math.max(0, 1 + ep / Q.r) ** 2.4)) * (ep < 0 ? 1 : 0), Math.min(F.depth, F.depth * (1 - clamp(1 + ec / F.half, 0, 1) ** 2.2)) * (ec < 0 ? 1 : 0), .02 + Math.min(.4, -e * .1)); const b = Math.min(bed + .12 * noise(x / 5, z / 5) * clamp(-e / 4, 0, 1), -.01); H[k] = inRiver ? Math.min(H[k], b) : b; return; }
    const bank = .02 + e * .11 + Math.max(0, e - 9 - 3 * noise(x / 30, z / 30)) ** 2 / 13;
    if (final) { if (e < 6 && wall < .02) H[k] = clamp(H[k], Math.min(1, .02 + e * .09), Math.max(H[k] > 0 ? .02 + e * .3 : 0, .02 + e * .3)); return; }
    const low = smin(H[k], bank, Math.min(2, e * .1)); if (wall < .001) { H[k] = low; return; }
    const [ds, ls] = sd(st, x, z), rim = F.top + 1.6 * noise(x / 6, z / 6) * sstep(4, 9, ds), valley = F.top - .5 + ls * .3 + Math.max(0, ds - 2.2) * .75 + Math.max(0, ds - 8) ** 2 * .05;
    let top = Math.min(Math.max(H[k], mix(rim, H[k], sstep(14, 40, e))), Math.max(valley, F.top - .5)); top = mix(top, H[k], sstep(45, 70, e));
    const ledge = 5.2 + 1.8 * noise(x / 7 + 3, z / 7), q = clamp((e - .4) / ledge, 0, 1), face = mix(bank, top, q < 1 ? mix(q, sstep(0, 1, q), .6) : 1); H[k] = mix(low, face, wall);
  });
}
// The village and farm pads nearly touch and differ by 2 m, so their outer 15 m form a gentle ramp instead of a step.
function pads() { each((k, x, z) => { let W = 1, Y = H[k]; for (const q of Object.values(PLACES)) { const d = Math.hypot(x - q.x, z - q.z); if (d < q.r + q.blend) { const t = 1 - sstep(q === PLACES.village || q === PLACES.farms ? q.r - 15 : q.r + 2, q.r + q.blend, d), w = t / (1 - t + 1e-7); W += w; Y += w * q.y; } } H[k] = Y / W; }); }
each(k => { if (H[k] < 6) H[k] = 2.2 + 3.8 * Math.exp((H[k] - 6) / 3.8); });   // no hollow outside the river may reach the water level
water(false); falls(false); pads();
const natural = (() => { const S = Float32Array.from(H); for (let q = 0; q < 8; q++) blur(S); return (x, z) => bil(S, WORLD_SIZE, x, z); })();
for (const r of roads) profile(r, natural);
{ // cut and fill: the land is clamped between slopes that start at the road shoulder
  const lo = new Float32Array(N * N).fill(-1e9), hi = new Float32Array(N * N).fill(1e9), bestD = new Float32Array(N * N).fill(1e9), bestH = new Float32Array(N * N);
  for (const r of roads) {
    const D = new Float32Array(N * N).fill(1e9), Y = new Float32Array(N * N);
    segDist(null, r.p, 70, WORLD_SIZE, (k, d, s, t) => { if (r.id === 'north' && onBridge((r.p[s][0] + r.p[s + 1][0]) / 2, (r.p[s][1] + r.p[s + 1][1]) / 2)) return; if (d < D[k]) D[k] = d, Y[k] = mix(r.h[s], r.h[s + 1], t); });
    each((k, x, z) => { if (D[k] > 69) return; let e = Math.max(0, D[k] - r.width / 2 - 1.5);
      if (r.id === 'north' && onBridge(x, z, 0)) e = Math.max(e, (BRIDGE.length / 2 - 2.6 - Math.abs(z - BRIDGE.z)) * 1.6);
      const cut = .85 + .45 * noise(x / 23, z / 23), fill = .52;
      lo[k] = Math.max(lo[k], Y[k] - e * fill - e * e * .004); hi[k] = Math.min(hi[k], Y[k] + e * cut + e * e * .02);
      const de = Math.max(0, D[k] - r.width / 2 - 1.5); if (de < bestD[k]) bestD[k] = de, bestH[k] = Y[k]; });
  }
  // Stacked hairpins: the ground between two legs runs straight from one to the other, a bank everyone can see over.
  for (const r of roads.filter(r => r.stacked)) {
    const cut = HAIRPINS.bends.map(([x, z]) => { let b = 0, bd = 1e9; r.p.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) bd = d, b = i; }); return b; }), edge = [0, ...cut, r.p.length - 1], D1 = new Float32Array(N * N).fill(1e9), D2 = D1.slice(), Y1 = new Float32Array(N * N), Y2 = Y1.slice();
    for (let g = 1; g < edge.length; g++) { const o = edge[g - 1], D = new Float32Array(N * N).fill(1e9), Y = new Float32Array(N * N); segDist(null, r.p.slice(o, edge[g] + 1), 30, WORLD_SIZE, (k, d, s, t) => { if (d < D[k]) D[k] = d, Y[k] = mix(r.h[o + s], r.h[o + s + 1], t); }); for (let k = 0; k < N * N; k++) if (D[k] < D1[k]) { D2[k] = D1[k]; Y2[k] = Y1[k]; D1[k] = D[k]; Y1[k] = Y[k]; } else if (D[k] < D2[k]) { D2[k] = D[k]; Y2[k] = Y[k]; } }
    { const V = PLACES.viewpoint; each((k, x, z) => { if (Math.hypot(x - V.x, z - V.z) < V.r + 3) { lo[k] = hi[k] = bestH[k] = V.y; bestD[k] = 0; } }); }
    for (let k = 0; k < N * N; k++) { if (D2[k] > 29) continue; const w = sstep(29, 23, D1[k] + D2[k]), m = r.width / 2 + 1.6, a = Math.max(0, D1[k] - m), b = Math.max(0, D2[k] - m), y = a + b > 0 ? (Y1[k] * b + Y2[k] * a) / (a + b) : Y1[k]; if (w > 0 && Math.hypot(pos(k % N, WORLD_SIZE) - PLACES.viewpoint.x, pos((k / N) | 0, WORLD_SIZE) - PLACES.viewpoint.z) > PLACES.viewpoint.r + 3) { lo[k] = mix(Math.max(lo[k], -50), y, w); hi[k] = mix(Math.min(hi[k], 500), y, w); } }
  }
  each((k, x, z) => { const ax = Math.abs(x - BRIDGE.x), az = Math.abs(z - BRIDGE.z) - BRIDGE.length / 2; if (ax > 40 || az < -24 || az > 40) return;
    const in_ = Math.max(0, -az - 2.6) * 1.9, e = Math.max(in_, Math.max(0, ax - 5), Math.max(0, az - 9)), t = clamp(1 - (az - 2) / 7, 0, 1);
    lo[k] = Math.max(lo[k], BRIDGE.y - e * .52 - e * e * .004); if (az > -2.6) hi[k] = Math.min(hi[k], BRIDGE.y + e * .9);
    if (e === 0 && (bestD[k] > 0 || t > 0)) { bestH[k] = bestD[k] > 0 ? BRIDGE.y : mix(bestH[k], BRIDGE.y, t); bestD[k] = 0; } });
  each((k, x, z) => { if (bestD[k] > 68) return; const b = bestD[k];
    let h = b > 0 ? clamp(H[k], lo[k], Math.max(lo[k], hi[k])) : bestH[k];
    if (b > 0 && b < 5) h = mix(bestH[k], h, sstep(0, 5, b) * .5 + .5);
    if (onBridge(x, z, -2.7)) h = Math.max(H[k], lo[k]);
    H[k] = h; });
  // raw cut faces slump to about 55 degrees, the road bench itself stays put
  const m0 = 1.45 * CN; for (let q = 0; q < 40; q++) for (const [o, l] of [[1, 1], [N, 1], [N + 1, Math.SQRT2], [N - 1, Math.SQRT2]]) for (let k = N; k < N * N - N - 1; k++) { const d = H[k] - H[k + o], m = m0 * l; if (d > m || d < -m) { const e = (d > 0 ? d - m : d + m) * .25, a = bestD[k] > .1, b = bestD[k + o] > .1; if (a) H[k] -= b ? e : 2 * e; if (b) H[k + o] += a ? e : 2 * e; } }
}
water(true); falls(true);
log('places, roads, river');

// ---------- 5. join with the far map ----------
{ const inner = 1012, S = Float32Array.from(H), d0 = new Float32Array(N * N);
  each2(FAR, (k, x, z) => { const cx = clamp(x, -inner, inner), cz = clamp(z, -inner, inner); d0[k] = bil(S, WORLD_SIZE, cx, cz) - bil(far, FAR, cx, cz); });
  const F2 = Float32Array.from(far), RF = field(river, 300, FAR);
  each2(FAR, (k, x, z) => { const d = Math.max(Math.abs(x), Math.abs(z)) - inner;
    if (d <= 0) F2[k] = bil(S, WORLD_SIZE, x, z);
    else { let h = Math.max(far[k], 2.5) + d0[k] * (1 - sstep(0, 260, d));
      const e = RF[k] - RIVER.width / 2, el = Math.hypot(x - LAKE.x, z - LAKE.z) - LAKE.r; h = Math.max(h, Math.min(2.2, .1 + Math.min(Math.max(e, 0), el) * .12));
      if (e < 120) h = Math.min(h, .3 + Math.max(0, e) * .2 + (Math.max(0, e) / 25) ** 2); if (e < 4) h = Math.min(h, -2.2 * clamp((4 - e) / 14, 0, 1) - .05); F2[k] = h; } });
  far = F2;
  each((k, x, z) => { const d = Math.max(Math.abs(x), Math.abs(z)); if (d > 996) H[k] = mix(H[k], bil(far, FAR, x, z), sstep(996, 1016, d)); });
}
function each2(size, f) { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) f(j * N + i, pos(i, size), pos(j, size)); }

// ---------- 6. masks ----------
function skyVis(M, size, reach) {
  const c = size / N, out = new Float32Array(N * N), dirs = [...Array(8)].map((_, i) => [Math.cos((i + .5) * Math.PI / 4), Math.sin((i + .5) * Math.PI / 4)]), steps = []; for (let r = c * 1.5; r < reach; r *= 1.75) steps.push(r / c);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let s = 0; const h = M[j * N + i];
    for (const [dx, dz] of dirs) { let t = 0; for (const r of steps) { const a = clamp(Math.round(i + dx * r), 0, N - 1), b = clamp(Math.round(j + dz * r), 0, N - 1), q = (M[b * N + a] - h) / (r * c); if (q > t) t = q; } s += 1 - t / Math.sqrt(1 + t * t); }
    out[j * N + i] = s / 8; }
  return out;
}
function flowAcc(M) {
  const ix = new Uint32Array(N * N), q = new Float64Array(N * N); for (let k = 0; k < N * N; k++) q[k] = Math.round((2000 - M[k]) * 1000) * 2097152 + k; q.sort(); for (let k = 0; k < N * N; k++) ix[k] = q[k] % 2097152;
  const A = new Float32Array(N * N).fill(1), nb = [1, -1, N, -N, N + 1, N - 1, -N + 1, -N - 1];
  for (const k of ix) { const i = k % N, j = (k / N) | 0; if (!i || !j || i === N - 1 || j === N - 1) continue; let b = 0, bo = 0; for (let n = 0; n < 8; n++) { const d = (M[k] - M[k + nb[n]]) * (n < 4 ? 1 : .7071); if (d > b) b = d, bo = nb[n]; } if (bo) A[k + bo] += A[k]; }
  return A;
}
const mask = new Uint8Array(N * N * 4), farmask = new Uint8Array(N * N * 2);
{ const ao = skyVis(H, WORLD_SIZE, 260), fl = flowAcc(H), S = Float32Array.from(H); for (let q = 0; q < 5; q++) blur(S);
  for (let k = 0; k < N * N; k++) flowSum[k] = clamp(Math.max(Math.log2(fl[k]) - 4.5, 0) / 9 + .12 * Math.min(sedSum[k] * 1.2, 2), 0, 1); blur(flowSum);
  for (let k = 0; k < N * N; k++) { mask[k * 4] = 255 * clamp(1 - sstep(1, 22, wet[k]) - sstep(.6, 3.2, H[k]), 0, 1); mask[k * 4 + 1] = 255 * flowSum[k]; mask[k * 4 + 2] = 255 * ao[k]; mask[k * 4 + 3] = clamp(128 + (H[k] - S[k]) * 110, 0, 255); }
  const fa = skyVis(far, FAR, 1100), ff = flowAcc(far); for (let k = 0; k < N * N; k++) { farmask[k * 2] = 255 * fa[k]; farmask[k * 2 + 1] = 255 * clamp((Math.log2(ff[k]) - 3) / 9, 0, 1); }
}
log('masks');

// ---------- 7. write ----------
let mn = 1e9, mx = -1e9; for (const h of far) { if (h < mn) mn = h; if (h > mx) mx = h; }
const farScale = (mx - mn) / 65535, f16 = Uint16Array.from(far, h => Math.round((h - mn) / farScale));
mkdirSync(OUT, { recursive: true });
writeFileSync(path.join(OUT, 'height.bin'), H); writeFileSync(path.join(OUT, 'far.bin'), f16); writeFileSync(path.join(OUT, 'mask.bin'), mask); writeFileSync(path.join(OUT, 'farmask.bin'), farmask);
writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify({ res: N, size: WORLD_SIZE, farSize: FAR, farOffset: mn, farScale, droplets: DROPS, roads: Object.fromEntries(roads.map(r => [r.id, r.h.length])) }));

// ---------- 8. validate ----------
const fails = [], check = (ok, m) => { console.log(`${ok ? ' ok ' : 'FAIL'} ${m}`); if (!ok) fails.push(m); }, hAt = (x, z) => bil(H, WORLD_SIZE, x, z);
for (const r of roads) {
  let g = 0, gx = 0, cross = 0; const q = [];
  r.p.forEach(([x, z]) => q.push(r.id === 'north' && onBridge(x, z, 1) ? BRIDGE.y : hAt(x, z)));
  for (let i = 3; i < q.length; i++) { const v = Math.abs(q[i] - q[i - 3]) / (r.s[i] - r.s[i - 3]); if (v > g) g = v, gx = i; }
  r.p.forEach(([x, z], i) => { if (r.id === 'north' && onBridge(x, z, 1) || !i || i === q.length - 1) return; const tx = r.p[i + 1][0] - r.p[i - 1][0], tz = r.p[i + 1][1] - r.p[i - 1][1], l = Math.hypot(tx, tz), o = r.width / 2 - .3; cross = Math.max(cross, Math.abs(hAt(x - tz / l * o, z + tx / l * o) - hAt(x + tz / l * o, z - tx / l * o)) / (2 * o)); });
  const lim = r.trail ? .23 : r.kind === 'tar' ? .14 : .18; check(g <= lim && cross < (r.trail ? .18 : .14), `road ${r.id} (${r.kind}, ${r.s.at(-1).toFixed(0)} m): max grade ${(g * 100).toFixed(1)}% at ${r.p[gx].map(v => v.toFixed(0))}, crossfall ${(cross * 100).toFixed(1)}%, y ${Math.min(...q).toFixed(1)}..${Math.max(...q).toFixed(1)}`);
}
for (const k in PLACES) { const q = PLACES[k]; let e = 0; for (let a = 0; a < 64; a++) for (const f of k === 'village' || k === 'farms' ? [0, .3, .6, .83] : [0, .3, .6, .85, .99]) e = Math.max(e, Math.abs(hAt(q.x + Math.cos(a / 10.186) * q.r * f, q.z + Math.sin(a / 10.186) * q.r * f) - q.y)); check(e < .12, `pad ${k}: y ${q.y}, max deviation ${e.toFixed(3)} m`); }
for (const s of [-1, 1]) { const z = BRIDGE.z + s * BRIDGE.length / 2; let e = 0; for (const o of [-2.5, 0, 2.5]) e = Math.max(e, Math.abs(hAt(BRIDGE.x + o, z + s * .5) - BRIDGE.y)); check(e < .06, `bridge end z=${z}: off deck by ${e.toFixed(3)} m`); }
{ let o = 0; for (const [x, z] of road('north').p) if (Math.abs(z - BRIDGE.z) <= BRIDGE.length / 2 + 2) o = Math.max(o, Math.abs(x - BRIDGE.x)); check(o <= 1, `bridge: road centre is at most ${o.toFixed(2)} m off the deck axis`); }
{ const f = RIVER.ford, p = samplePath(RIVER.points, 2); let d = 0, w = 1e9; for (const [x, z] of p) if (Math.hypot(x - f.x, z - f.z) < f.r * .7) d = Math.max(d, -hAt(x, z)); for (const [x, z] of p) if (Math.hypot(x - f.x, z - f.z) > f.r * 2.2) w = Math.min(w, -hAt(x, z)); check(d > .4 && d <= .8, `ford depth ${d.toFixed(2)} m`); check(w > 2, `river channel min depth ${w.toFixed(2)} m`); check(-hAt(LAKE.x, LAKE.z) > 7, `lake depth ${(-hAt(LAKE.x, LAKE.z)).toFixed(1)} m`); }
{ let inW = 0, stray = 0, peak = 0, st = 0; for (let k = 0; k < N * N; k++) { if (H[k] < WATER_LEVEL) { inW++; if (wet[k] > 3) stray++; } peak = Math.max(peak, H[k]); }
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const k = j * N + i; st = Math.max(st, Math.hypot(H[k + 1] - H[k], H[k + N] - H[k]) / CN); }
  check(stray === 0, `under water: ${(inW * CN * CN / 1e4).toFixed(2)} ha, ${stray} stray cells`); { const o = v1.H; let c = 0, n = 0, m = 0; for (let k = 0; k < N * N; k++) if (o[k] < 80) { n++; const d = Math.abs(o[k] - PRE[k]); if (d > .5) c++; } console.log(` ..  low ground (<80 m) altered by more than 0.5 m: ${(100 * c / n).toFixed(2)}% of ${(n * CN * CN / 1e4).toFixed(0)} ha`); }
  check(peak > 250 && peak < 420, `highest point ${peak.toFixed(0)} m (far ${mx.toFixed(0)} m), steepest ${(Math.atan(st) * 57.3).toFixed(0)} deg`); }

if (pv > 0) { // shaded preview: near map left, far map right
  const px = Buffer.alloc((N * 2 * 3 + 1) * N); const put = (o, M, size, m, ch, vi) => { const c = size / N; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, a = M[Math.min(k + 1, N * N - 1)] - M[Math.max(k - 1, 0)], b = M[Math.min(k + N, N * N - 1)] - M[Math.max(k - N, 0)], l = Math.hypot(a, b, 2 * c), s = clamp((a * .55 + b * .45 + 2 * c * .7) / l, 0, 1), v = m[k * ch + vi] / 255, t = clamp(M[k] / 380, 0, 1), w = M[k] < 0; const q = j * (N * 6 + 1) + 1 + (o + i) * 3; px[q] = w ? 40 : 255 * s * v * (.55 + t * .4); px[q + 1] = w ? 90 : 255 * s * v * (.65 + t * .3); px[q + 2] = w ? 160 : 255 * s * v * (.4 + t * .5); } };
  put(0, H, WORLD_SIZE, mask, 4, 2); put(N, far, FAR, farmask, 2, 0);
  const crcT = Int32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); let c = -1; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); const o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeInt32BE(~c, b.length + 4); return o; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(N * 2, 0); ih.writeUInt32BE(N, 4); ih[8] = 8; ih[9] = 2;
  writeFileSync(process.argv[pv + 1], Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(px, { level: 3 })), chunk('IEND', Buffer.alloc(0))]));
}
for (const r of roads.filter(r => r.trail)) { let c = 0, f = 0; r.p.forEach(([x, z]) => { const d = bil(PRE, WORLD_SIZE, x, z) - hAt(x, z); c = Math.max(c, d); f = Math.max(f, -d); }); console.log(` ..  track ${r.id}: deepest cut ${c.toFixed(1)} m, highest fill ${f.toFixed(1)} m`); }
log(fails.length ? `${fails.length} violation(s)` : 'terrain is valid');
if (fails.length) process.exit(1);
