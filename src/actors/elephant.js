// Asian elephant: one implicit-surface hide mesh skinned to a skeleton, planted-foot gait, spring trunk.
// createElephant({kind,seed}) -> { root, height, radius, set, update, dispose }. +z forward, origin on the ground between the feet.
// trumpet: pass true once per call (it ends by itself after about two seconds).
// Extra set() options: ground:(x,z)=>y (feet follow slopes), look: yaw of the head in radians, eat:boolean (trunk to mouth).
import * as THREE from 'three';
import { Sdf, polygonize, sheet, tube, merge, toGeometry } from './sdf.js';
import { surfaceMaterial } from './surface.js';
import { Gait, ik2, damp, clamp, lerp, sstep } from './rig.js';
import { rng } from '../core/layout.js';

const KIND = {
  cow: { S: .98, dome: 1, girth: 1, trunkR: .96, legR: .95, tusk: 'tush' },
  bull: { S: 1.14, dome: 1.03, girth: 1.03, trunkR: 1.05, legR: 1.04, tusk: 'bull' },
  tusker: { S: 1.28, dome: 1.07, girth: 1.05, trunkR: 1.1, legR: 1.06, tusk: 'great' },
  calf: { S: .5, dome: .72, girth: .96, trunkR: .98, legR: 1.12, tusk: null, calf: true },
};
// Skeleton: [name, parent, x, y, z] in unit space (adult cow is about 2.45 high)
const TR = [[1.90, 1.84, .205], [1.70, 1.955, .185], [1.50, 2.025, .163], [1.30, 2.06, .144], [1.10, 2.075, .127], [.92, 2.08, .112], [.74, 2.08, .1], [.57, 2.085, .09], [.42, 2.1, .081], [.29, 2.13, .073], [.17, 2.18, .064]];
const B = [['rootb', -1, 0, 0, 0], ['body', 0, 0, 1.72, 0], ['chest', 1, 0, 1.8, .55], ['hip', 1, 0, 1.8, -.7], ['neck', 2, 0, 1.98, .95], ['head', 4, 0, 2.08, 1.28], ['jaw', 5, 0, 1.78, 1.42]];
const ix = {}; const add = (n, par, x, y, z) => { B.push([n, ix[par], x, y, z]); ix[n] = B.length - 1; }; B.forEach((b, i) => ix[b[0]] = i);
for (let i = 0; i < 10; i++) add('t' + i, i ? 't' + (i - 1) : 'head', 0, TR[i][0], TR[i][1]);
for (const [s, n] of [[1, 'L'], [-1, 'R']]) { add('ear' + n, 'head', .34 * s, 2.1, 1.3); add('tip' + n, 'ear' + n, .42 * s, 2.0, 1.0); add('lid' + n, 'head', .3 * s, 2.04, 1.7); }
const TAIL = [[2.0, -1.36], [1.72, -1.5], [1.42, -1.54], [1.12, -1.54]]; TAIL.forEach((p, i) => add('tail' + i, i ? 'tail' + (i - 1) : 'hip', 0, p[0], p[1]));
const LEG = [];
for (const [f, a, b, c, foot] of [['F', [.33, 1.5, .72], [.355, 1.0, .645], [.35, .24, .73], .76], ['H', [.27, 1.42, -.84], [.31, .84, -.735], [.29, .26, -.93], -.89]]) for (const [s, n] of [[1, 'L'], [-1, 'R']]) {
  const k = f + n; add('u' + k, 'body', a[0] * s, a[1], a[2]); add('l' + k, 'body', b[0] * s, b[1], b[2]); add('f' + k, 'body', c[0] * s, c[1], c[2]);
  LEG.push({ k, s, front: f === 'F', a: new THREE.Vector3(a[0] * s, a[1], a[2]), b: new THREE.Vector3(b[0] * s, b[1], b[2]), c: new THREE.Vector3(c[0] * s, c[1], c[2]), foot, pole: new THREE.Vector3(0, 0, f === 'F' ? -1 : 1) });
}
const n3 = (x, y, z) => Math.sin(x * 1.7 + 2 * Math.sin(y * .9 + z)) * Math.sin(y * 1.3 + 1.7 * Math.sin(z * 1.1 - x)) * Math.sin(z * 1.5 + 1.3 * Math.sin(x * 1.2 + y));

function buildSdf(K) {
  const s = new Sdf(), g = K.girth, calf = K.calf ? 1 : 0, D = K.dome;
  s.ell([0, 1.6, -.06], [.64 * g, .635, 1.0], { bone: ix.body, k: .1 });
  s.ell([0, 1.42, -.02], [.5 * g, .5, .74], { bone: ix.body, k: .22 });
  s.ell([0, 1.70, .56], [.5 * g, .66, .56], { bone: ix.chest, k: .25 });
  s.ell([0, 1.70, -.76], [.53 * g, .62, .60], { bone: ix.hip, k: .25 });
  for (const [a, b, A, C] of [[[0, 2.06, .78, .25], [0, 2.14, .42, .27], ix.chest, ix.chest], [[0, 2.14, .42, .27], [0, 2.175, .02, .27], ix.chest, ix.body], [[0, 2.175, .02, .27], [0, 2.13, -.42, .26], ix.body, ix.body], [[0, 2.13, -.42, .26], [0, 1.98, -.98, .22], ix.body, ix.hip]]) s.cone(a.slice(0, 3), a[3], b.slice(0, 3), b[3], { bone: A, boneB: C, k: .2 });
  s.ell([.36, 1.72, .70], [.17, .52, .27], { sym: 1, bone: ix.chest, k: .14, rot: [.12, 0, 0] });
  s.ell([.33, 1.86, -.80], [.19, .24, .32], { sym: 1, bone: ix.hip, k: .16 });
  s.cone([0, 1.86, .84], .47, [0, 2.0, 1.28], .335, { bone: ix.chest, boneB: ix.neck, k: .2, s: .1 });
  // legs
  const L = K.legR;
  for (const q of LEG) {
    const u = ix['u' + q.k], l = ix['l' + q.k], f = ix['f' + q.k], S = q.s, a = q.a, b = q.b, c = q.c;
    if (q.front) {
      s.cone([a.x, 1.42, a.z], .235 * L, [b.x, b.y, b.z + .03], .185 * L, { bone: u, k: .17 }).cone([b.x, b.y, b.z + .03], .185 * L, [c.x, .44, c.z - .005], .138 * L, { bone: l, k: .1 });
      s.ell([b.x, b.y + .02, b.z - .1], [.1, .15, .1], { bone: l, k: .12 }).ell([c.x, .47, c.z + .045], [.12 * L, .1, .1], { bone: l, k: .1 });
      s.cone([c.x, .42, c.z], .136 * L, [c.x, .1, q.foot], .172 * L, { bone: l, boneB: f, k: .08 });
    } else {
      s.cone([a.x - .01 * S, 1.38, a.z], .31, [b.x, b.y, b.z], .19 * L, { bone: u, k: .17 }).cone([b.x, b.y, b.z], .188 * L, [c.x, .4, c.z + .01], .128 * L, { bone: l, k: .1 });
      s.ell([b.x, b.y + .02, b.z + .09], [.13, .14, .1], { bone: l, k: .1 }).ell([c.x, .42, c.z - .05], [.09, .12, .09], { bone: l, k: .08 });
      s.cone([c.x, .38, c.z], .128 * L, [c.x, .1, q.foot], .16 * L, { bone: l, boneB: f, k: .08 });
    }
    s.ell([c.x, .055, q.foot + .012], [(q.front ? .192 : .172) * L, .1, (q.front ? .205 : .195) * L], { bone: f, k: .07 });
  }
  // flank fold between belly and thigh
  s.cone([.44, 1.42, -.48], .1, [.37, 1.0, -.6], .06, { sym: 1, bone: ix.body, k: .22 });
  // head
  const hy = calf * -.03;
  s.ell([0, 2.1 + hy, 1.44], [.335, .36, .36], { bone: ix.head, k: .16 });
  s.ell([.135, 2.07 + .29 * D, 1.40], [.205, .24 * (.6 + .4 * D), .27], { sym: 1, bone: ix.head, k: .13 });
  s.cone([0, 2.2, 1.63], .19, [0, 1.93, 1.80], .205 * K.trunkR, { bone: ix.head, k: .16 });
  s.ell([.235, 1.92, 1.46], [.145, .24, .25], { sym: 1, bone: ix.head, k: .12 });
  s.ell([.25, 2.125, 1.68], [.075, .05, .12], { sym: 1, bone: ix.head, k: .1, rot: [.35, .35, 0] });
  s.ell([.22, 1.955, 1.72], [.09, .05, .12], { sym: 1, bone: ix.head, k: .12, rot: [.5, .3, 0] });
  s.ell([.415, 2.22, 1.52], [.09, .15, .15], { sym: 1, sub: 1, k: .2 });
  s.ell([0, 2.68, 1.40], [.03, .16, .3], { sub: 1, k: .16 });
  const tk = K.tusk === 'great' ? 1.35 : K.tusk === 'bull' ? 1.12 : .8;
  s.cone([.14, 1.98, 1.74], .105 * tk ** .5, [.185, 1.6, 1.9], .076 * tk, { sym: 1, bone: ix.head, k: .12 });
  s.cone([0, 1.78, 1.36], .2, [0, 1.52, 1.66], .085, { bone: ix.jaw, k: .13 }).cone([0, 1.52, 1.66], .085, [0, 1.47, 1.76], .035, { bone: ix.jaw, k: .06 });
  s.ell([0, 1.72, 1.12], [.24, .2, .32], { bone: ix.neck, k: .2 });
  // trunk
  const T = TR.map(p => [0, p[0], p[1]]), R = TR.map(p => p[2] * K.trunkR);
  for (let i = 0; i < 10; i++) s.cone(T[i], R[i], T[i + 1], R[i + 1], { bone: ix['t' + i], boneB: ix['t' + Math.min(9, i + 1)], k: i ? .05 : .14, s: .03 });
  s.cone([0, .185, 2.235], .032, [0, .1, 2.285], .017, { bone: ix.t9, k: .05 });
  s.ell([.022, .1, 2.18], [.017, .05, .022], { sym: 1, sub: 1, k: .02 });
  s.warp = (x, y, z, d) => {
    let w = 0; if (d < .3 && y > .5) w = .012 * n3(x * 6, y * 5, z * 7) + (z < 1.2 && z > -1.2 && y < 2.1 ? .006 * n3(x * 9, y * 4 + 5, z * 17) : 0);
    const m = Math.max(d + w, .004 - y); return m - d;
  };
  return s;
}
function surfaceX(s, y, z, sx) { let x = .8; for (let i = 0; i < 40; i++) { const d = s.eval(x * sx, y, z); if (d < 5e-4) break; x -= d * .9; } return x * sx; }

function ear(S, n) {
  // Asian ear: closed leaf outline (y, z), rounded behind, soft fold along the top, narrow lower lobe
  const root = v => [lerp(2.36, 1.82, v), lerp(1.33, 1.27, v)], ctrl = [[2.37, 1.285], [2.445, 1.15], [2.455, .99], [2.37, .835], [2.19, .755], [1.98, .785], [1.78, .89], [1.615, 1.015], [1.545, 1.10], [1.62, 1.19], [1.80, 1.25]].map(p => new THREE.Vector3(0, p[0], p[1]));
  const C = new THREE.CatmullRomCurve3(ctrl), V = new THREE.Vector3(), N = 40;
  const F = (uu, v) => {
    const front = uu < .5, t = front ? uu * 2 : 2 - uu * 2, u = Math.sin(t * Math.PI / 2) * .45 + t * .55, r = root(v); C.getPoint(v, V); const d = Math.hypot(V.y - r[0], V.z - r[1]) * u / .58;
    let y = lerp(r[0], V.y, u), z = lerp(r[1], V.z, u), x = .265 + .43 * d ** .66 + .03 * Math.sin(d * 3.1) + (.014 * Math.sin(v * 10 + u * 3) + .006 * Math.sin(v * 23 + 1)) * u * u * Math.min(1, d);
    const f = sstep(.52, .12, v) * sstep(.02, .10, v) * sstep(.62, 1, u); x += f * .022; y -= f * f * .055; z += f * .012;       // upper rim folds over softly
    const th = .020 * Math.sqrt(Math.max(0, 1 - u ** 6)) + .012 * (1 - u); return [(x + (front ? th : -th)) * S, y, z];
  };
  return sheet(36, N, F, { flip: S > 0, weights: (uu, v) => { const u = uu < .5 ? uu * 2 : 2 - uu * 2, a = sstep(.0, .25, u), b = sstep(.3, 1, u); return [[ix.head, 1 - a], [ix['ear' + n], a * (1 - b * .8)], [ix['tip' + n], a * b * .8]]; }, aux: (uu, v) => { const u = uu < .5 ? uu * 2 : 2 - uu * 2; return [uu < .5 ? .75 + .25 * u : .5 + .3 * u, 0, 0, sstep(.25, 1, u) * .95 + .1]; } });
}
const blob = (c, r, bone, aux, o = {}) => sheet(o.nu || 10, o.nv || 6, (u, v) => { const a = u * 6.28318, b = v * Math.PI, y = Math.cos(b), q = Math.sin(b); let p = [Math.cos(a) * q * r[0], y * r[1], Math.sin(a) * q * r[2]]; if (o.ry) { const C = Math.cos(o.ry), S = Math.sin(o.ry); p = [p[0] * C + p[2] * S, p[1], p[2] * C - p[0] * S]; } return [c[0] + p[0], c[1] + p[1], c[2] + p[2]]; }, { wrap: true, weights: { bone }, aux });

const cache = {};
function geometry(kind) {
  if (cache[kind]) return cache[kind];
  const K = KIND[kind], s = buildSdf(K), parts = [], R = rng(kind.length * 7 + 3), t0 = performance.now();
  const hide = polygonize(s, { min: [-.8, -.02, -1.5], max: [.8, 2.75, 2.42], h: .034, tris: 8600, tris2: 2500, s: .055, ao: .4, err: .012, aux: (x, y, z, n, a, i) => {
    a[i + 1] = 0; const tr = z > 1.75 ? sstep(2.0, 1.75, y) * sstep(1.72, 1.85, z) : 0; a[i + 2] = tr;
    a[i + 3] = Math.max(tr * sstep(.2, 1.9, y) * .8, z > 1.45 ? sstep(.1, -.1, Math.abs(y - 1.9) - .25) * .45 : 0);
  } });
  parts.push(hide, ear(1, 'L'), ear(-1, 'R'));
  // eyes, lids
  const eyes = [];
  for (const [S, n] of [[1, 'L'], [-1, 'R']]) {
    const y = 2.035, z = 1.695, x = surfaceX(s, y, z, S), g = [0, 0, 0]; s.grad(x, y, z, .03, g); const r = K.calf ? .038 : .031, ry = Math.atan2(g[0], g[2]), c = [x - g[0] * r * .52, y - g[1] * r * .5, z - g[2] * r * .52]; eyes.push(c);
    parts.push(blob(c, [r, r, r], ix.head, [.9, 1, ry, S], { nu: 14, nv: 10 }));
    const N = new THREE.Vector3(...g), T = new THREE.Vector3(N.z, 0, -N.x).normalize(), U = new THREE.Vector3().crossVectors(N, T).normalize(); if (U.y < 0) U.negate();
    const ring = (R1, r1, off, o) => sheet(16, 6, (u, v) => { const a = u * 6.28318, b = v * 6.28318, ca = Math.cos(a), sa = Math.sin(a), al = R1 * (1 + .28 * Math.abs(ca) ** 3), q = al + r1 * Math.cos(b), h = off + r1 * Math.sin(b) - .3 * r1 * ca * ca; const X = ca * q * 1.12, Y = sa * q * (sa > 0 ? .72 : .66); return [c[0] + T.x * X + U.x * Y + N.x * h, c[1] + U.y * Y + N.y * h, c[2] + T.z * X + U.z * Y + N.z * h]; }, { wrap: true, weights: { bone: ix.head }, aux: o });
    parts.push(ring(r * .9, r * .3, r * .6, [.5, 0, 0, .1]), ring(r * 1.38, r * .42, r * .2, [.75, 0, 0, .1]));
    parts.push(sheet(10, 6, (u, v) => { const a = (u - .5) * Math.PI, b = v * 1.5 - .15, q = r * 1.06; const X = Math.sin(a) * Math.cos(b * .98), Y = Math.sin(b), Z = Math.cos(a) * Math.cos(b * .98); return [c[0] + (T.x * X + U.x * Y + N.x * Z) * q, c[1] + (U.y * Y + N.y * Z) * q, c[2] + (T.z * X + U.z * Y + N.z * Z) * q]; }, { weights: { bone: ix['lid' + n] }, aux: [.6, 0, 0, .2] }));
  }
  // toenails
  for (const q of LEG) { const n = q.front ? 5 : 4, R0 = (q.front ? .19 : .172) * K.legR; for (let i = 0; i < n; i++) { const a = (i - (n - 1) / 2) * (q.front ? .5 : .52) + q.s * .08, cx = q.c.x + Math.sin(a) * R0 * .95, cz = q.foot + .012 + Math.cos(a) * R0 * 1.02; parts.push(blob([cx, .052, cz], [.036, .043, .017], ix['f' + q.k], [.85, 2, 0, 0], { ry: a, nu: 8, nv: 5 })); } }
  // tail and tuft
  const tail = [[0, 2.02, -1.28, .06], [0, 1.88, -1.42, .05], [0, 1.66, -1.51, .037], [0, 1.4, -1.54, .029], [0, 1.15, -1.54, .023], [0, .95, -1.53, .017]];
  const tw = v => { const y = lerp(2.02, .95, v), a = []; let i = 0; while (i < 3 && y < TAIL[i + 1][0]) i++; const f = i < 3 ? sstep(TAIL[i][0], TAIL[i + 1][0], y) : 0; a.push([ix['tail' + i], 1 - f]); if (i < 3) a.push([ix['tail' + (i + 1)], f]); return v < .02 ? [[ix.hip, 1]] : a; };
  parts.push(tube(tail, 8, { segs: 14, weights: (u, v) => tw(v), aux: [.85, 0, 0, .1] }));
  const hair = (p, d, len, w, bone) => { const side = new THREE.Vector3(d[2], 0, -d[0]); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize(); const h = { n: 4 }; parts.push(sheet(1, 2, (u, v) => { const k = (u - .5) * w * (1 - v * .8); return [p[0] + d[0] * len * v + side.x * k, p[1] + d[1] * len * v - len * .12 * v * v, p[2] + d[2] * len * v + side.z * k]; }, { weights: () => bone, aux: [.9, 3, 0, 0], lod: 2 })); };
  for (let i = 0; i < 46; i++) { const a = R() * 6.28, y = 1.12 - R() * .24, z = -1.535; hair([Math.cos(a) * .013, y, z + Math.sin(a) * .013], [Math.cos(a) * .22, -1, Math.sin(a) * .22], .2 + R() * .2, .011, [[ix.tail3, 1]]); }
  const cand = []; for (let i = 0; i < hide.n; i++) { const y = hide.pos[i * 3 + 1], z = hide.pos[i * 3 + 2], ny = hide.nor[i * 3 + 1]; if ((K.calf ? y > 1.6 : y > 2.25) && ny > .25 && (z > 1.2 || (K.calf && R() < .7) || R() < .12)) cand.push(i); }
  const nh = K.calf ? 620 : 220; for (let j = 0; j < nh && cand.length; j++) { const i = cand[Math.floor(R() * cand.length)] * 3, n = hide.nor, p = hide.pos, W = [0, 1, 2, 3].map(c => [hide.si[i / 3 * 4 + c], hide.sw[i / 3 * 4 + c]]); const jx = (R() - .5) * .05, jz = (R() - .5) * .05; hair([p[i] + jx - n[i] * .012, p[i + 1] - n[i + 1] * .012, p[i + 2] + jz - n[i + 2] * .012], [n[i] + (R() - .5) * .7, n[i + 1], n[i + 2] - .3 + (R() - .5) * .5], (K.calf ? .11 : .07) * (.6 + R() * .7), K.calf ? .004 : .0026, W); }
  const body = merge(parts), S = K.S; const G = toGeometry(body, S);
  // tusks
  const tusk = (pts, bone = ix.head) => merge([1, -1].map(q => { const P = pts.map((p, i) => [(p[0] + (q < 0 ? .012 * i : 0)) * q, p[1] + (q < 0 ? .018 * i : 0), p[2] - (q < 0 ? .02 * i : 0), p[3]]); return tube(P, 16, { segs: pts.length * 4, weights: { bone }, aux: (u, v) => [lerp(.45, 1, sstep(0, .2, v)), 4, v, 0] }); }));
  const T = { tush: [[.18, 1.68, 1.86, .03], [.2, 1.52, 1.94, .028], [.212, 1.45, 1.985, .02], [.215, 1.425, 2.0, .001]],
    bull: [[.17, 1.75, 1.82, .055], [.2, 1.55, 1.93, .056], [.24, 1.33, 2.06, .054], [.275, 1.16, 2.25, .048], [.28, 1.08, 2.46, .038], [.255, 1.09, 2.63, .024], [.235, 1.13, 2.72, .002]],
    great: [[.17, 1.78, 1.82, .072], [.205, 1.55, 1.94, .075], [.26, 1.28, 2.06, .074], [.315, 1.03, 2.25, .07], [.335, .87, 2.52, .064], [.3, .81, 2.82, .055], [.215, .87, 3.09, .044], [.11, 1.0, 3.29, .03], [.035, 1.12, 3.38, .015], [.01, 1.16, 3.4, .001]] }[K.tusk];
  const res = cache[kind] = { ...G, tusk: T && toGeometry(tusk(T), S), stump: null, eyes: eyes.map(e => e.map(c => c * S)), K };
  if (T && K.tusk !== 'tush') { const r = T[1][3]; res.stump = toGeometry(merge([1, -1].map(q => { const a = new THREE.Vector3(.185 * q, 1.62, 1.9), d = new THREE.Vector3(.033 * q, -.21, .125).normalize(), e = new THREE.Vector3(1, 0, 0).addScaledVector(d, -d.x).normalize(), f = new THREE.Vector3().crossVectors(d, e);
    return sheet(16, 8, (u, v) => { const w = Math.min(1, v / .5), t = Math.max(0, (v - .5) / .5), c = u * 6.28318, rr = r * (1 - t) * (1 + (t > 0 && t < .3 ? 0 : 0)), h = w * .125 + (v > .5 ? .006 * Math.sin(c * 3 + 1) * (1 - t) - t * .012 : 0); return [0, 1, 2].map(i => a.getComponent(i) + d.getComponent(i) * h + (e.getComponent(i) * Math.cos(c) + f.getComponent(i) * Math.sin(c)) * rr); }, { wrap: true, weights: { bone: ix.head }, aux: (u, v) => [.8, 5, v, 0] }); })), S); }
  res.ms = performance.now() - t0; return res;
}

const mats = new Map();
function material(variant) {
  if (mats.has(variant)) return mats.get(variant); const r = rng(variant * 31 + 5);
  const u = { uDust: { value: new THREE.Vector4(.35 + r() * .45, .25 + r() * .5, r() * 10, .8 + r() * .35) }, uCalf: { value: variant >= 10 ? 1 : 0 } };
  const m = surfaceMaterial({ color: 0xffffff, roughness: .82, metalness: 0, side: THREE.DoubleSide }, { head: 'uniform vec4 uDust; uniform float uCalf;', main: /* glsl */`
    float id = vAux.y; vec3 p = vRest;
    if (id < .5) {
      vec2 a, b, c; vec3 g3 = tri(tNoise, p + 3.7, tw, 1.3, c), g1 = tri(tHide, p, tw, 4.2, a), g2 = tri(tHide, (p + (c.xyx-.5)*.34).yzx*vec3(.8,1.,1.15), tw.yzx, 1.15, b).zxy;
      vec4 big = triV(tNoise, p + uDust.z, tw, .31); float n = big.z, fine = triV(tNoise, p, tw, 4.3).w;
      float tr = vAux.z, wob = c.x*2.4 + n*3.; float sp = 26.*mix(1.,1.5,uCalf), q = p.y*sp + wob + .35*sin(p.x*18.), fade = sat(1.4 - fwidth(q)*1.6);
      float ring = pow(.5+.5*sin(6.28318*q), .6); float legs = smoothstep(1.05,.55,p.y)*(1.-tr)*smoothstep(1.,.45,abs(vRestN.y)); 
      float q2 = p.y*15. + wob*1.6 + c.y*2., ring2 = pow(.5+.5*sin(6.28318*q2), .5);
      grad = g1*.5 + g2*.34 + g3*.12; grad.y += (cos(6.28318*q)*.55*tr + cos(6.28318*q2)*.2*legs)*fade;
      float cav = mix(1., .5+.58*a.x*1.2, .75) * mix(1., .62+.45*b.x*1.15, .42) * mix(1., .62+.45*ring, tr*.8*fade) * mix(1., .8+.25*ring2, legs*.6*fade); cav = min(cav, 1.15);
      col = mix(vec3(.098,.089,.080), vec3(.205,.186,.166), smoothstep(.25,.72,n*.65+fine*.35)) * uDust.w * mix(1.,1.12,uCalf);
      float dustN = smoothstep(.32,.66, n*.55 + c.y*.45);
      float top = smoothstep(.35,.95,vRestN.y)*smoothstep(1.2,1.9,p.y); float low = smoothstep(1.35,.25,p.y)*(1.-tr*.6);
      vec3 dust = mix(vec3(.23,.115,.062), vec3(.27,.17,.105), c.x);
      col = mix(col, dust, sat((top*uDust.y*.8 + low*uDust.x*.8 + .17)*(.35+.9*dustN))*(.55+.45*a.x));
      float mud = smoothstep(.5,.0,p.y + (n-.5)*.7)*.8; col = mix(col, vec3(.075,.046,.030), mud*smoothstep(.35,.6,c.x+.25*mud)); 
      col *= cav;
      float pk = vAux.w; vec4 s1 = triV(tNoise,p+.7,tw,2.3), s2 = triV(tNoise,p+.3,tw,8.5); float spots = smoothstep(.62,1.02, pk*.72 + (s1.w-.5)*1.15 + (s2.w-.5)*.75 + .16); col = mix(col, mix(col*1.15, vec3(.34,.215,.17), .62)*(.75+.3*cav), spots*smoothstep(.15,.5,pk)*.72);
      rgh = mix(.74, .95, sat(dustN*low + a.x*.45)); 
      col *= mix(.55, 1., AO);
    } else if (id < 1.5) {
      vec3 f = vec3(sin(vAux.z),0.,cos(vAux.z)); float d = dot(normalize(vRestN), normalize(f+vec3(0.,-.06,.22))); float iris = smoothstep(.70,.75,d), pup = smoothstep(.945,.96,d);
      col = mix(vec3(.045,.028,.022), mix(vec3(.13,.058,.016), vec3(.05,.02,.008), smoothstep(.93,.78,d)), iris); col *= 1.-.97*pup; col *= mix(1.,.25, smoothstep(.0,.02,.02-abs(d-.73))); rgh = .06; AO = .8;
    } else if (id < 2.5) { float n = triV(tNoise, p, tw, 5.).z; col = mix(vec3(.13,.10,.078), vec3(.24,.195,.15), n)*mix(.55,1.,smoothstep(.01,.05,p.y)); rgh = .62; grad = vec3(0.,(n-.5)*.4,0.); }
    else if (id < 3.5) { col = mix(vec3(.016,.012,.010), vec3(.10,.055,.030), uCalf*.8); rgh = .55; }
    else if (id < 4.5) { vec4 n = triV(tNoise, p*vec3(1.,1.,.35), tw, 2.2); float v = vAux.z; col = mix(vec3(.50,.385,.235), vec3(.68,.59,.44), smoothstep(.1,.7,v)); col *= mix(.72,1.05, smoothstep(.3,.65,n.z)); col = mix(col, vec3(.20,.12,.065), smoothstep(.34,.0,v)*(.35+n.w*.7)); float ck = smoothstep(.02,.0,abs(n.w-.5))*.10; col *= 1.-ck; rgh = mix(.32,.55,n.z); }
    else { float v = vAux.z, n = triV(tNoise, p, tw, 9.).z; col = v < .5 ? vec3(.46,.36,.24) : mix(vec3(.40,.30,.21), vec3(.13,.055,.038), smoothstep(.62,.95,v+n*.2-.1)); col = mix(col, vec3(.14,.07,.05), smoothstep(.3,.75,n)*.6); rgh = .7; }
  ` }, u, 'ele');
  mats.set(variant, m); return m;
}

const STANCE = { stride: s => 1.35 + Math.min(s, 6) * .34, duty: s => lerp(.76, .56, sstep(.6, 4.5, s)), lift: s => .13 + .1 * sstep(.5, 4, s), step: .75, slack: .16 };
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), inv = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(), X = new THREE.Vector3(1, 0, 0);

export function createElephant({ kind = 'cow', seed = 1 } = {}) {
  const geo = geometry(kind), K = geo.K, S = K.S, R = rng(seed * 977 + 13), size = .95 + R() * .1, root = new THREE.Group(), rig = new THREE.Group(); root.add(rig); rig.scale.setScalar(size); root.name = 'elephant-' + kind;
  const bones = B.map(b => { const o = new THREE.Bone(); o.name = b[0]; return o; }); B.forEach((b, i) => { const p = b[1] < 0 ? [0, 0, 0, 0, 0] : B[b[1]]; bones[i].position.set((b[2] - (p[2] || 0)) * S, (b[3] - (p[3] || 0)) * S, (b[4] - (p[4] || 0)) * S); if (b[1] >= 0) bones[b[1]].add(bones[i]); });
  for (const [n, e] of [['L', geo.eyes[0]], ['R', geo.eyes[1]]]) bones[ix['lid' + n]].position.set(e[0], e[1] - 2.08 * S, e[2] - 1.28 * S);
  rig.add(bones[0]); rig.updateMatrixWorld(true); const b = n => bones[ix[n]], skel = new THREE.Skeleton(bones, bones.map((o, i) => new THREE.Matrix4().copy(rig.matrixWorld).invert().multiply(o.matrixWorld).invert()));
  const mat = material((kind === 'calf' ? 10 : 0) + Math.floor(R() * 4)), all = [];
  const mk = g => { const m = new THREE.SkinnedMesh(g, mat); m.bind(skel, new THREE.Matrix4()); m.bindMode = THREE.DetachedBindMode; m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.3 * S, .3 * S), 2.9 * S); m.computeBoundingSphere = () => {}; all.push(m); return m; };
  const lod = new THREE.LOD(), near = new THREE.Group(), far = new THREE.Group(); near.add(mk(geo.near)); far.add(mk(geo.far)); let tn, tf, sn;
  if (geo.tusk) { near.add(tn = mk(geo.tusk.near)); far.add(tf = mk(geo.tusk.far)); } if (geo.stump) { near.add(sn = mk(geo.stump.near)); sn.visible = false; }
  lod.addLevel(near, 0); lod.addLevel(far, 38, .1); rig.add(lod);
  // detached bind: bone matrices are world, so vertex -> world directly; undo mesh matrixWorld
  for (const m of all) { m.bindMode = THREE.AttachedBindMode; m.bindMatrix.identity(); m.bindMatrixInverse.identity(); }

  const s = { speed: 0, turn: 0, alarm: 0, dead: false, trumpet: false, tusks: kind !== 'calf' && (kind !== 'cow' || R() < .55), ground: null, look: 0, eat: false };
  const legs = LEG.map(l => ({ ...l, a: l.a.clone().multiplyScalar(S), b: l.b.clone().multiplyScalar(S), c: l.c.clone().multiplyScalar(S), bones: [b('u' + l.k), b('l' + l.k), b('f' + l.k)] }));
  const homes = legs.map((l, i) => ({ home: l.c.clone().multiplyScalar(size), phase: [.25, .75, 0, .5][[0, 1, 2, 3].indexOf(i)] })), sc = S * size;
  const o = { stride: v => STANCE.stride(v / Math.sqrt(sc)) * sc * .9, duty: v => STANCE.duty(v / Math.sqrt(sc)), lift: v => STANCE.lift(v) * sc, step: STANCE.step, slack: STANCE.slack * sc }, gait = new Gait(root, homes, o);
  const tk = Array.from({ length: 10 }, () => ({ x: 0, z: 0, vx: 0, vz: 0 })); let time = R() * 100, dead = 0, first = true, al = 0, tr = 0, spd = 0, trn = 0, blink = 2, side = R() < .5 ? 1 : -1, moodT = 0, mood = 0, eat = 0, look = 0, flap = R() * 6, sit = 0, call = 0; const wave = [0, 0, 0].map(() => R() * 6);
  const tuskVis = () => { if (tn) { tn.visible = tf.visible = s.tusks; if (sn) sn.visible = s.dead && !s.tusks; } }; tuskVis();

  function pose(dt) {
    time += dt; const t = time; if (s.trumpet && (call -= dt) <= 0) s.trumpet = false; spd = damp(spd, s.speed, 5, dt); trn = damp(trn, s.turn, 4, dt); al = damp(al, s.dead ? 0 : s.alarm, 4, dt); tr = damp(tr, s.trumpet && !s.dead ? 1 : 0, s.trumpet ? 5 : 3, dt); look = damp(look, clamp(s.look || 0, -.9, .9), 3, dt);
    if (s.dead) dead = first ? 1 : Math.min(1, dead + dt / 2.6); else dead = 0;
    const D = dead, fall = D <= 0 ? 0 : D < 1 ? sstep(.18, .92, D) ** 1.7 : 1, buckle = sstep(0, .35, D) * (1 - fall), live = 1 - sstep(0, .5, D);
    gait.update(dt, s.dead ? 0 : s.speed, s.dead ? 0 : s.turn, s.ground); const ph = gait.t * Math.PI * 2, w = sstep(.1, 1.2, Math.abs(spd)) * live, run = sstep(2, 5, Math.abs(spd)) * live;
    let gy = 0, gp = 0, gr = 0; const F = gait.feet; if (s.ground) { gy = (F[0].gy + F[1].gy + F[2].gy + F[3].gy) / 4 / size; gp = Math.atan2((F[2].gy + F[3].gy - F[0].gy - F[1].gy) / 2, 1.65 * sc); }
    const breath = Math.sin(t * 1.5 + wave[0]) * live;
    // body
    const body = b('body'); const hurt = D > 0 && D < 1 ? Math.sin(D * 9) * .06 : 0;
    const by = (1.72 - .012 * (1 - live)) * S + gy + (-.018 - .02 * run) * S * w + Math.sin(ph * 4 + .6) * .012 * S * w + Math.sin(ph * 2) * .02 * S * run - buckle * .3 * S;
    const lateral = Math.sin(ph + .5) * .03 * w + Math.sin(t * .55 + wave[1]) * .012 * (1 - w) * live; sit = damp(sit, lateral, 8, dt);
    body.position.set(sit * S, by, 0); E.set(gp + Math.sin(ph * 2 + 1.2) * .013 * w - al * .015 + buckle * .1, 0, -sit * .5 + clamp(-trn * spd * .02, -.05, .05) + hurt); body.quaternion.setFromEuler(E);
    if (fall > 0) { Q.setFromAxisAngle(tmp.set(0, 0, 1), side * 1.535 * fall); body.quaternion.premultiply(Q); body.position.lerp(tmp.set(-side * .55 * S, .60 * K.girth * S, 0), fall); const bump = D > .9 && D < 1 ? Math.sin((D - .9) * 31) * .02 : 0; body.position.y += bump * S; }
    b('chest').rotation.set(breath * .004, clamp(trn * .12, -.12, .12) + Math.sin(ph) * .012 * w, 0); b('hip').rotation.set(0, clamp(-trn * .1, -.1, .1) - Math.sin(ph) * .014 * w, Math.sin(ph) * .02 * w);
    const br = 1 + breath * .008; body.scale.set(br, 1 + breath * .003, 1);
    b('chest').scale.setScalar(1);
    // legs
    body.updateMatrix(); inv.copy(body.matrix).invert(); const off = body.position;
    legs.forEach((l, i) => {
      const f = F[i]; tmp.copy(f.pos).divideScalar(size); const bodyRestY = 1.72 * S;
      if (D > 0) { tmp2.copy(l.c); const topSide = l.s === side ? 1 : 0; // body space, relaxed on the flank
        tmp2.y += (l.front ? .1 : .13) * S; tmp2.z += (l.front ? (topSide ? .26 : .02) : (topSide ? -.05 : .2)) * S; tmp2.x += -side * (topSide ? .34 : .06) * S; tmp2.y -= bodyRestY; tmp.applyMatrix4(inv).lerp(tmp2, sstep(.12, .85, D)); }
      else tmp.applyMatrix4(inv);
      const A = tmp2.copy(l.a); A.y -= bodyRestY; const r = l.rel ||= { a: A.clone(), b: l.b.clone().setY(l.b.y - bodyRestY), c: l.c.clone().setY(l.c.y - bodyRestY), pole: l.pole }; A.copy(r.a);
      if (l.front) { A.z += clamp((tmp.z - r.c.z) * .12, -.08 * S, .08 * S); A.y += f.air * .02 * S; } const end = ik2(l.bones[0], l.bones[1], r, A, tmp, l.pole); const fb = l.bones[2]; fb.position.copy(end);
      const back = f.sw >= 0 ? Math.sin(Math.PI * Math.min(1, f.sw * 1.15)) : 0, push = f.sw < 0 && w > 0 ? sstep(.86, 1, f.st) * .3 * w : 0; Q.copy(body.quaternion).invert(); const lim = 1 - sstep(0, .5, D);
      Q2.setFromAxisAngle(X, (back * (l.front ? .75 : .5) * (.5 + .5 * w) + push + gp) * lim); Q.slerp(Q2.clone().identity(), 1 - lim); fb.quaternion.copy(Q).multiply(Q2); if (D > 0) fb.quaternion.slerp(l.bones[1].quaternion, 1 - lim);
    });
    // head
    const nod = Math.sin(ph * 2 + .9) * .035 * w, idle = live * (1 - w);
    const hx = nod + breath * .006 - al * .17 - tr * .26 + .05 * w + idle * (.03 + .03 * Math.sin(t * .31 + wave[2])) + eat * .02, hyaw = clamp(trn * .28, -.35, .35) + look * .8 + idle * (1 - al) * (.13 * Math.sin(t * .23 + wave[1]) + .05 * Math.sin(t * .61));
    b('neck').rotation.set(hx * .45 * live, hyaw * .5 * live - fall * side * .42, fall * side * .05 + Math.sin(ph) * .014 * w); b('head').rotation.set(hx * .55 * live + fall * .12, hyaw * .5 * live + fall * side * .2, 0); b('jaw').rotation.x = tr * .32 + eat * (.08 + .06 * Math.sin(t * 5)) + fall * .1;
    // trunk
    moodT -= dt; if (moodT < 0) { moodT = 3 + R() * 6; mood = R() < .3 ? 1 : R() < .4 ? 2 : 0; } eat = damp(eat, (s.eat || (mood === 1 && w < .3 && al < .2)) && !s.dead ? 1 : 0, 1.6, dt); const sniff = mood === 2 ? 1 : 0;
    for (let i = 0; i < 10; i++) {
      const u = i / 9, k = tk[i]; let x = 0, z = 0; // x<0 lifts the trunk forward and up
      x += idle * (.035 * Math.sin(t * .8 - i * .55 + wave[0]) + sniff * (i > 5 ? -.13 : .02)) + w * (.05 * Math.sin(ph * 2 - i * .5) - .012 * (i > 4 ? 1 : -.3)); z += .045 * Math.sin(t * .63 - i * .5 + wave[2]) * idle + w * .05 * Math.sin(ph - i * .55);
      x += eat * [-.32, -.22, -.1, .1, .42, .62, .62, .52, .36, .2][i]; x += al * (1 - tr) * [-.42, -.36, -.26, -.18, -.1, .02, .12, .2, .26, .2][i] * (1 + .08 * Math.sin(t * 3 - i)); x += tr * [-.72, -.42, -.26, -.18, -.12, -.12, -.1, -.1, -.13, -.18][i] + tr * .03 * Math.sin(t * 17 - i);
      z -= clamp(trn, -1, 1) * .04 * w;
      if (D > 0) { const q = sstep(.3, 1, D); x = lerp(x, [-.1, .1, .16, .16, .18, .2, .2, .18, .12, .05][i], q); z = lerp(z, side * [-.16, -.14, -.04, .08, .1, .08, .03, 0, 0, 0][i], q); }
      const st = lerp(60, 26, u), dm = lerp(12, 6.5, u), h = Math.min(dt, .04); if (first) { k.x = x; k.z = z; } else { k.vx += ((x - k.x) * st - k.vx * dm) * h; k.vz += ((z - k.z) * st - k.vz * dm) * h; k.x += k.vx * h; k.z += k.vz * h; }
      b('t' + i).rotation.set(k.x, 0, k.z);
    }
    // ears
    flap += dt * lerp(1.7, 2.6, w) * (1 - al * .5); const pulse = Math.max(0, Math.sin(flap)) ** 2 * (.6 + .4 * Math.sin(flap * .21)), spread = al * .95 + tr * .3 + pulse * .34 * live * (1 - al * .8) - .12;
    for (const [q, n] of [[1, 'L'], [-1, 'R']]) { const drop = fall * (q === side ? .15 : -.05), a = (spread + al * .05 * Math.sin(t * 5 + q)) * live - fall * (q === side ? .42 : .5); b('ear' + n).rotation.set(0, -q * a, q * (drop - al * .1)); b('tip' + n).rotation.y = damp(b('tip' + n).rotation.y, -q * ((-.25 * pulse + .1 * al - .3 * Math.cos(flap) * pulse) * live - fall * .2), 8, dt); }
    // eyelids: open -> rotated up under the brow
    blink -= dt; if (blink < 0) blink = 2 + R() * 5; const lid = s.dead ? sstep(.4, 1, D) * .82 : blink < .16 ? 1 : .12; for (const n of ['L', 'R']) { const y = Math.atan2(b('lid' + n).position.x, .16 * S); Q.setFromAxisAngle(tmp.set(Math.cos(y), 0, -Math.sin(y)), lerp(-1.25, .75, lid)); b('lid' + n).quaternion.copy(Q); }
    for (let i = 0; i < 4; i++) { const sw = Math.sin(t * 1.15 - i * .7 + wave[1]) * (.09 + .07 * Math.max(0, Math.sin(t * .37))); b('tail' + i).rotation.set((al * [.75, .35, .1, .05][i] + run * .12) * live + fall * [.1, .1, .05, 0][i], 0, live * (sw + w * .05 * Math.sin(ph - i * .6)) + fall * side * [.25, -.1, -.1, 0][i]); }
    if (dt > 0) first = false;
  }
  const api = { root, height: 2.42 * sc * (kind === 'tusker' ? 1.03 : 1), radius: 1.05 * sc, triangles: { near: geo.near.index.count / 3 + (geo.tusk ? geo.tusk.near.index.count / 3 : 0), far: geo.far.index.count / 3 }, buildMs: geo.ms, bones: b,
    set(n) { Object.assign(s, n); if ('trumpet' in n) call = n.trumpet ? 2.2 : 0; if ('tusks' in n || 'dead' in n) tuskVis(); }, update(dt) { pose(Math.min(dt, .1)); }, dispose() { skel.dispose(); root.removeFromParent(); } };
  if (K.calf) { b('head').scale.setScalar(1.13); b('t0').scale.setScalar(.72); for (const n of ['L', 'R']) b('ear' + n).scale.setScalar(.92); }
  pose(0); return api;
}
