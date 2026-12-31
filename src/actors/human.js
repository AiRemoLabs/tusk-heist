// Humans: layered smooth meshes (skin, clothes, hair) skinned to one skeleton, merged into one draw call; procedural animation.
// createHuman({role,seed}) -> { root, muzzle, set, update, dispose }. +z forward, right hand is -x, origin on the ground.
// muzzle: Object3D at the barrel tip, its +z is the shot direction. fire: pass true once per shot (it re-arms itself).
// seated:'jeep'|'bike' -> root origin is the seat cushion contact point: vehicle.seat.add(human.root) with root at 0,0,0.
// Extra set() options: steer -1..1 (seated hands), ground:(x,z)=>y, look (head yaw), cheer:'point' to point, turn (rad/s).
import * as THREE from 'three';
import { Sdf, polygonize, sheet, tube, merge, toGeometry } from './sdf.js';
import { surfaceMaterial } from './surface.js';
import { Gait, ik2, limb, damp, clamp, lerp, sstep } from './rig.js';
import { weaponMesh } from './weapons.js';
import { makeHeads, HAIRLINE_GLSL } from './head.js';
import { rng } from '../core/layout.js';

const BN = [['root', -1, 0, 0, 0], ['hips', 0, 0, .95, 0], ['spine', 1, 0, 1.08, 0], ['chest', 2, 0, 1.24, -.01], ['neck', 3, 0, 1.46, -.02], ['head', 4, 0, 1.55, -.005]];
const ix = {}; BN.forEach((b, i) => ix[b[0]] = i); const add = (n, p, v) => { BN.push([n, ix[p], ...v]); ix[n] = BN.length - 1; };
const SH = [.176, 1.395, -.015], EL = [.318, 1.163, -.02], WR = [.426, .931, .01], FI = [.464, .848, .012], HP = [.092, .915, 0], KN = [.1, .5, .012], AN = [.105, .085, -.025], TO = [.11, .025, .1];
for (const [s, n] of [[1, 'L'], [-1, 'R']]) { const m = v => [v[0] * s, v[1], v[2]]; add('ua' + n, 'chest', m(SH)); add('fa' + n, 'chest', m(EL)); add('ha' + n, 'chest', m(WR)); add('fi' + n, 'ha' + n, m(FI)); add('th' + n, 'root', m(HP)); add('sh' + n, 'root', m(KN)); add('ft' + n, 'root', m(AN)); add('to' + n, 'ft' + n, m(TO)); }
const SYM = n => ({ sym: 1, bone: ix[n + 'L'], boneR: ix[n + 'R'] });
const memo = new Map(), once = (k, f) => { if (!memo.has(k)) { const t = performance.now(); memo.set(k, f()); if (globalThis.DBG) console.warn('T', k.slice(0, 30), (performance.now() - t).toFixed(0)); } return memo.get(k); };
const setId = (p, id, f) => { for (let i = 0; i < p.n; i++) { p.aux[i * 4 + 1] = id; if (f) f(p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2], p.aux, i * 4); } return p; };
const wob = (x, y, z) => Math.sin(x * 31 + y * 17 + 2 * Math.sin(z * 23 + y * 9)) * Math.sin(y * 41 - z * 13 + 1.6 * Math.sin(x * 27));

const { head, hair, facial, hat } = makeHeads(ix, once, setId, p => mirror(p));
// ---------- limbs ----------
const handF = once('handf', () => { const a = .425, d = [Math.sin(a), -Math.cos(a), .02], n = [-Math.cos(a), -Math.sin(a), 0]; return (al, ac, th) => [WR[0] + d[0] * al + n[0] * th, WR[1] + d[1] * al + n[1] * th, WR[2] + d[2] * al + ac + n[2] * th]; });
const hands = () => once('hands', () => {
  const s = new Sdf(), H = SYM('ha'), F = SYM('fi'), P = handF, a = .425;
  s.cone(P(-.01, 0, 0), .0255, P(.03, .002, 0), .024, { ...H, k: .012, flat: [Math.cos(a), Math.sin(a), 0, 1.35] }).ell(P(.056, .003, 0), [.0145, .046, .040], { ...H, k: .015, rot: [0, 0, a] }).ell(P(.04, .024, .008), [.013, .028, .018], { ...H, k: .012, rot: [.3, 0, a] });
  for (let i = 0; i < 4; i++) { const ac = .030 - i * .0185, L = [.072, .080, .075, .058][i], r = .0088 - i * .0006, b = P(.09 - Math.abs(i - 1.3) * .004, ac, 0), m = P(.09 + L * .55, ac * 1.06, .008), e = P(.09 + L * .95, ac * 1.05, .026); s.cone(b, r * 1.05, m, r, { ...F, k: .006 }).cone(m, r, e, r * .8, { ...F, k: .004 }); }
  s.cone(P(.018, .024, .010), .0135, P(.052, .046, .020), .0100, { ...H, k: .012 }).cone(P(.052, .046, .020), .0098, P(.084, .044, .030), .0078, { ...H, k: .005 });
  const one = polygonize(s, { min: [.36, .73, -.05], max: [.54, .97, .09], h: .0045, tris: 1050, tris2: 110, s: .01, ao: .014, err: .008 }); return merge([one, mirror(one)]);
});
function mirror(p) { const o = { n: p.n, pos: p.pos.slice(), nor: p.nor.slice(), si: p.si.slice(), sw: p.sw, aux: p.aux.slice(), idx: p.idx.slice(), idx2: p.idx2 && p.idx2.slice() }; const mp = {}; for (const n in ix) if (n.endsWith('L') && ix[n.slice(0, -1) + 'R'] !== undefined) { mp[ix[n]] = ix[n.slice(0, -1) + 'R']; mp[ix[n.slice(0, -1) + 'R']] = ix[n]; } for (let i = 0; i < p.n; i++) { o.pos[i * 3] *= -1; o.nor[i * 3] *= -1; for (let c = 0; c < 4; c++) o.si[i * 4 + c] = mp[o.si[i * 4 + c]] ?? o.si[i * 4 + c]; } for (const k of ['idx', 'idx2']) if (o[k]) for (let i = 0; i < o[k].length; i += 3) { const t = o[k][i + 1]; o[k][i + 1] = o[k][i + 2]; o[k][i + 2] = t; } return o; }
const arms = from => once('arms' + from, () => { const s = new Sdf(), L = (a, b, t) => a.map((v, i) => lerp(v, b[i], t)); if (from < .5) s.cone(L(SH, EL, from * 2), .040, EL, .036, { bone: ix.uaL, k: .02 }).cone(EL, .037, L(EL, WR, .3), .041, { bone: ix.faL, k: .02 }); s.cone(L(EL, WR, .3), .041, WR, .0262, { bone: ix.faL, k: .02 }); const p = polygonize(s, { min: [.1, .9, -.08], max: [.48, 1.48, .07], h: .014, tris: 420, tris2: 90, s: .02, ao: .04, err: .02 }); return merge([p, mirror(p)]); });
const legs = () => once('legs', () => { const s = new Sdf(); s.cone(HP, .074, KN, .05, { bone: ix.thL, k: .03 }).cone(KN, .049, [.102, .36, -.022], .051, { bone: ix.shL, k: .03 }).cone([.102, .36, -.022], .051, [.105, .11, -.028], .033, { bone: ix.shL, k: .03 }).ell([.1, .51, .035], [.032, .038, .025], { bone: ix.shL, k: .02 }); const p = polygonize(s, { min: [0, .06, -.1], max: [.2, 1.0, .1], h: .017, tris: 460, tris2: 100, s: .025, ao: .05, err: .02 }); return merge([p, mirror(p)]); });
function feet(kind) {
  return once('feet' + kind, () => {
    const s = new Sdf(), f = ix.ftL, t = ix.toL, boot = kind === 'boot', k = boot ? 1.18 : kind === 'shoe' ? 1.1 : .92; // boot, shoe, bare/sandal
    if (boot) s.cone([.105, .235, -.028], .043, [.105, .12, -.027], .042, { bone: ix.shL, k: .02 }).cone([.105, .12, -.027], .042, [.105, .07, -.026], .044, { bone: f, k: .03 }); else s.cone([.105, .15, -.028], .036 * k, [.105, .075, -.025], .039 * k, { bone: f, k: .03 });
    s.ell([.105, .04, -.05], [.035 * k, .038 * k, .036 * k], { bone: f, k: .03 }).cone([.106, .064, -.01], .037 * k, [.111, .034, .085], .028 * k, { bone: f, k: .035 }).ell([.112, .028, .115], [.043 * k, .024 * k, .05 * k], { bone: t, k: .03 });
    if (kind === 'bare') for (let i = 0; i < 5; i++) s.ell([.086 + i * .0145, .014, .168 - i * .0095], [i ? .0068 : .0105, i ? .009 : .012, .017], { bone: t, k: .006 });
    const c0 = kind === 'bare' ? .012 : .022; s.warp = (x, y, z, d) => { const m = Math.max(d, c0 - y); return m - d; };
    const one = [setId(polygonize(s, { min: [.03, -.005, -.12], max: [.19, boot ? .36 : .2, .22], h: boot ? .0105 : .0092, tris: boot ? 420 : 380, tris2: 130, s: .015, ao: .03, err: .02 }), kind === 'bare' ? 0 : 3)];
    // sole
    const w = z => .036 * k * (1 + .28 * sstep(-.02, .1, z) - .1 * sstep(.13, .17, z)), out = u => { const a = u * 6.283, z = -.088 + (Math.cos(a) * .5 + .5) * .265, q = Math.sqrt(Math.max(0, 1 - Math.abs(Math.cos(a)) ** 4)); return [.105 + (z + .05) * .05 + Math.sin(a) * q * (w(z) + .004), z]; };
    one.push(sheet(24, 4, (u, v) => { const [x, z] = out(u), h = c0 + .002, V = [[0, h], [1, h], [1, .003], [.96, 0], [0, 0]][Math.round(v * 4)]; return [lerp(.11, x, V[0]), V[1] + (z > .1 && kind !== 'bare' ? (z - .1) * .05 : 0), lerp(.04, z, V[0])]; }, { wrap: true, flip: true, weights: (u, v) => { const k = sstep(.05, .11, out(u)[1]) * (v > .05 && v < .95 ? 1 : 0); return [[f, 1 - k], [t, k]]; }, aux: [.7, 3, 1, 0] }));
    if (kind === 'bare') for (const e of [[.055, 0], [.148, 1]]) one.push(tube([[e[0] + (e[1] ? 0 : .012), .014, .03, .004], [e[1] ? .138 : .08, .052, .062, .0055], [.103, .043, .12, .005], [.103, .014, .135, .003]], 6, { segs: 8, flat: 1.8, weights: { bone: f }, aux: [.8, 3, 1, 0] })); // chappal straps
    if (boot) for (let i = 0; i < 6; i++) { const y = .085 + i * .028, z = .048 - i * .0085 + (i < 2 ? .012 - i * .008 : 0); one.push(tube([[.084, y, z - .008, .0018], [.106, y + .006, z + .006, .0028], [.128, y, z - .008, .0018]], 5, { segs: 4, weights: { bone: y > .15 ? ix.shL : f }, aux: [.8, 3, .5, 0] })); }
    const p = merge(one); return merge([p, mirror(p)]);
  });
}
// ---------- clothes ----------
// fat: 0 slim .. 1 heavy
function torso(kind, fat, fem) {
  return once(`torso${kind}${fat}${fem}`, () => {
    const s = new Sdf(), g = 1 + fat * .12, W = fem ? .92 : 1, bare = kind === 'bare', sl = kind === 'long' ? 1 : kind === 'rolled' ? .62 : kind === 'blouse' ? .32 : .41, o = bare ? -.008 : kind === 'blouse' ? .008 : .004;
    s.ell([0, 1.29, -.012], [.150 * W * (1 + fat * .05) + o, .165, .102 * g + o], { bone: ix.chest, k: .06 }).ell([0, 1.385, -.02], [.150 * W + o, .058, .072 + o], { bone: ix.chest, k: .07 }).ell([0, 1.13, .002], [.132 * W * g + o, .16, .095 * g + o], { bone: ix.spine, k: .07 });
    if (fat > .3) s.ell([0, 1.09, .05 + fat * .02], [.115 * g, .115, .075 * g], { bone: ix.spine, k: .08 });
    if (kind !== 'blouse') s.ell([0, .965, -.002], [.148 * (fem ? 1.08 : 1) * (1 + fat * .07) + o, bare ? .07 : .17, .108 * g + o], { bone: ix.hips, k: .06 });
    if (fem) s.ell([.066, 1.265, .070], [.056 + o, .058 + o, .050 + o], { bone: ix.chest, sym: 1, k: .03 }); else s.ell([.066, 1.315, .058], [.068, .05, .034], { bone: ix.chest, sym: 1, k: .04 });
    s.cone([.050, 1.452, -.036], .026 + o, [.120, 1.422, -.026], .030 + o, { bone: ix.neck, boneB: ix.chest, sym: 1, k: .045 }).cone([.03, 1.435, -.03], .042 + o, [.150, 1.398, -.018], .041 + o, { bone: ix.chest, sym: 1, k: .04 }); if (!bare) s.cone([0, 1.41, -.022], .070, [0, 1.458, -.026], .058, { bone: ix.chest, boneB: ix.neck, k: .02 }); else s.cone([0, 1.42, -.030], fem ? .044 : .056, [0, fem ? 1.445 : 1.48, -.026], fem ? .038 : .050, { bone: ix.chest, boneB: ix.neck, k: .05 });
    const E = SH.map((v, i) => sl <= .5 ? lerp(v, EL[i], sl * 2) : lerp(EL[i], WR[i], (sl - .5) * 2)), r = bare ? .046 : fem ? .0455 : .0485, A = SYM('ua'), B = SYM('fa');
    if (bare) { if (!fem) s.cone(SH, .049, EL, .036, { ...A, k: .035 }); }
    else if (sl <= .5) s.cone(SH, r - .003, E, r + (fem ? -.003 : .003), { ...A, k: .035 });
    else { s.cone(SH, r - .003, EL, r - .008, { ...A, k: .035 }).cone(EL, r - .009, E, sl > .9 ? .033 : .0425, { ...B, k: .02 }); if (sl < .9) s.cone(E, .0435, lerp3(EL, WR, sl * 2 - 1.12), .0435, { ...B, k: .006 }); else s.cone(lerp3(EL, WR, .95), .0325, WR, .0325, { ...B, k: .004 }); }
    const hem = kind === 'blouse' ? 1.14 : bare ? .93 : kind === 'kurta' || kind === 'tucked' || kind === 'rolled' || kind === 'long' ? .955 : .865;
    s.warp = (x, y, z, d) => { if (d > .06) return 0; const arm = Math.abs(x) > .2 ? 1 : 0; let w = bare ? (Math.abs(x) < .012 && z > 0 && y < 1.36 ? .003 : 0) : .0026 * wob(x * .55, y * .8, z * .55) + .0014 * wob(x * 1.3 + 4, y * .9 + x, z * 1.3) + arm * .0018 * Math.sin(y * 95 + x * 60 + 2 * Math.sin(z * 50)) + (hem > .94 && !arm ? .0042 * Math.sin(Math.atan2(x, z) * 13 + 2 * Math.sin(y * 30)) * sstep(1.08, .96, y) : 0); if (!bare && !arm && z > 0 && Math.abs(x) < .011) w -= .0024; if (hem > .94 && !bare && !arm) w += .014 * sstep(1.05, .995, y); if (hem < .9 && !arm) w -= .016 * sstep(1.02, .92, y); const cut = !bare && sl <= .5 && arm ? (Math.abs(x) - E[0]) * .5215 - (y - E[1]) * .853 : -1; const m = Math.max(d + w, cut, hem - y, bare ? -1 : y + z * .42 - 1.474); return m - d; };
    const parts = [setId(polygonize(s, { min: [-.52, .84, -.17], max: [.52, bare ? 1.52 : 1.49, .2], h: .0115, tris: bare ? 1500 : 2800, tris2: 420, s: .024, ao: .09, err: .012 }), bare ? 0 : 1)];
    if (!bare) { const D = new THREE.Vector3(...EL).sub(new THREE.Vector3(...(sl <= .5 ? SH : WR))).normalize().multiplyScalar(sl <= .5 ? 1 : -1), U = new THREE.Vector3(0, 0, 1), V = new THREE.Vector3().crossVectors(D, U).normalize(); U.crossVectors(V, D); const wd = kind === 'rolled' ? .040 : kind === 'long' ? .045 : .014, rr = (kind === 'long' ? .0342 : kind === 'rolled' ? .0456 : r + (fem ? -.0012 : .0048)), c0 = kind === 'long' ? lerp3(EL, WR, .90) : E;
      const cuff = sheet(20, 5, (u, v) => { const a = u * 6.283, q = prof([[-.013, -.030 / wd], [-.0022, -.012 / wd], [.0012, .02], [.0034, .5], [.0030, .97], [.0006, 1], [-.006, .8]], v), R1 = rr + q[0] + .0016 * Math.sin(a * 3 + 1) + .0010 * Math.sin(a * 7 + v * 5), h = (q[1] - .35) * wd; return [0, 1, 2].map(i => c0[i] + D.getComponent(i) * h + (U.getComponent(i) * Math.cos(a) + V.getComponent(i) * Math.sin(a)) * R1); }, { wrap: true, weights: { bone: sl <= .5 ? ix.uaL : ix.faL }, aux: (u, v) => [v > .9 ? .4 : .95, 1, 0, 0] }); parts.push(cuff, mirror(cuff)); }
    if (!bare && kind !== 'blouse' && !fem) { // collar, placket buttons, pocket
      parts.push(sheet(26, 4, (u, v) => { const a = .22 + u * (6.283 - .44), pt = sstep(.16, 0, Math.min(u, 1 - u)), V = v * 2, up = V < 1 ? V : 2 - V, out = V < 1 ? 0 : (V - 1); const R0 = .0625 + out * .012 + pt * .004 * out, y = 1.449 + up * .040 - (V > 1 ? out * .012 + pt * .022 * out : 0) - .022 * Math.cos(a) + .015 * Math.sin(a) ** 2; return [Math.sin(a) * (R0 + .0065), y, Math.cos(a) * (R0 + .009) - .022 + .012 * Math.cos(a)]; }, { flip: true, weights: () => [[ix.neck, .35], [ix.chest, .65]], aux: (u, v) => [v < .5 ? .5 : .95, 1, 0, 0] }));
      for (let i = 0; i < 6; i++) { const y = 1.40 - i * .068; if (y < hem + .03) break; let z = .2; for (let q = 0; q < 24; q++) { const d = s.eval(0, y, z); if (d < 3e-4) break; z -= d * .8; } parts.push(sheet(8, 2, (u, v) => { const a = u * 6.283, q = [0, 1, 1][Math.round(v * 2)] * .0052; return [Math.cos(a) * q, y + Math.sin(a) * q, z + (v > .9 ? -.002 : .0022)]; }, { wrap: true, flip: true, weights: { bone: y > 1.2 ? ix.chest : ix.spine }, aux: [.9, 1, 9, 0] })); }
      for (const S of kind === 'rolled' ? [1, -1] : [1]) { const g2 = (x, y) => { let z = .22; for (let q = 0; q < 24; q++) { const d = s.eval(x, y, z); if (d < 3e-4) break; z -= d * .8; } return z; }; parts.push(sheet(4, 5, (u, v) => { const x = S * lerp(.040, .104, u), y = lerp(1.352, 1.268, v), edge = u === 0 || u === 1 || v === 0 || v === 1; return [x, y, g2(x, y) + (edge ? .0012 : .0038) + (v > .1 && v < .35 ? .002 : 0)]; }, { flip: S > 0, weights: { bone: ix.chest }, aux: (u, v) => [u === 0 || u === 1 ? .85 : .97, 1, 0, 0] })); }
    }
    return merge(parts);
  });
}
const prof = (A, v) => { const t = Math.min(.9999, Math.max(0, v)) * (A.length - 1), i = Math.floor(t); return A[i].map((q, c) => lerp(q, A[i + 1][c], t - i)); };
const lerp3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const trousers = (fat, cargo, tight) => once(`tr${fat}${cargo}${tight}`, () => {
  const s = new Sdf(), g = 1 + fat * .1, T = SYM('th'), S = SYM('sh'), k = tight ? .8 : 1;
  s.ell([0, .955, -.004], [(tight ? .143 : .156) * (1 + fat * .07), .115, (tight ? .102 : .116) * g], { bone: ix.hips, k: .05 }).ell([.066, .925, -.052], [.075, .078, .062], { bone: ix.hips, sym: 1, k: .05 });
  s.cone([HP[0], .90, 0], .085 * g * (tight ? .95 : 1), KN, .064 * k, { ...T, k: .035 }).cone(KN, .064 * k, [AN[0], .13, AN[2]], (cargo ? .068 : .062) * k * (tight ? .86 : 1), { ...S, k: .03 });
  if (cargo) s.ell([.168, .66, 0], [.02, .075, .05], { ...T, k: .008 });
  s.cone([AN[0], .1, AN[2]], .05 * k, [AN[0], .02, AN[2]], .06, { sub: 1, sym: 1, k: .003 });
  s.warp = (x, y, z, d) => { if (d > .05) return 0; const kn = Math.exp(-(((y - .5) / .09) ** 2)), an = sstep(.32, .12, y), cr = Math.exp(-(((y - .86) / .06) ** 2)); let w = .0032 * wob(x * .5, y * .55, z * .5) + (kn * .0045 + cr * .004) * Math.sin(y * 110 + z * 40 + x * 30) + an * .006 * Math.sin(y * 120 + 2 * Math.sin(x * 60 + z * 45)); const m = Math.max(d + w * (tight ? .8 : 1), y - 1.012, (tight ? .1 : .075) - y); return m - d; };
  return setId(polygonize(s, { min: [-.24, .06, -.18], max: [.24, 1.03, .18], h: .0155, tris: 1500, tris2: 320, s: .028, ao: .08, err: .012 }), 2);
});
// wrapped cloth: mundu, lungi, sari skirt, kurta skirt
function wrap(kind, fat) {
  return once(`wrap${kind}${fat}`, () => {
    const kur = kind === 'kurta', sari = kind === 'sari', half = kind === 'half', open = !kur && !sari, y0 = kur ? .985 : 1.02, y1 = { long: .115, half: .50, sari: .03, kurta: .47 }[kind], g = 1 + fat * .1, id = kur ? 1 : 2, N = open ? 84 : 72, M = 18, len = y0 - y1, TURN = 6.28318 * 1.2, A1 = .55;
    // the mundu is a spiral: the outer edge ends at the front left and lies over the inner layer
    const ang = u => open ? A1 + (u - 1) * TURN : u * 6.28318, dfr = a => { a = (a - .12) % 6.28318; if (a > Math.PI) a -= 6.28318; if (a < -Math.PI) a += 6.28318; return a; };
    const P = (u, v) => {
      const a = ang(u), da = dfr(a), fr = Math.exp(-da * da / .16), t = v * len, s1 = sstep(0, .1, t), dn = sstep(.05, .9, t / .95);
      const sx = (.151 + .025 * s1) * g + (sari ? .034 : kur ? .062 : half ? .016 : -.004) * dn, sz = (.114 + .025 * s1) * g + (sari ? .048 : kur ? .05 : half ? .020 : -.004) * dn;
      let w = (.0055 * Math.sin(a * 6 + 1.6 * Math.sin(a * 2 + 1) + v * 2) + .0032 * Math.sin(a * 11 - v * 3 + 2 * Math.sin(a * 3))) * sstep(.06, .7, v) * (open ? 1.5 : 1) + .0016 * Math.sin(v * 34 + a * 3) * (1 - v), dy = .007 * Math.sin(a * 3 + 1) * v;
      if (sari) { const q = Math.sin(da * 30); w += Math.exp(-da * da / .11) * .013 * Math.sign(q) * Math.abs(q) ** .6 * sstep(.02, .2, v) + .012 * Math.sin((v * 9 + a * 1.3)) * sstep(.05, .3, v) * (1 - v) * .4; }
      if (open) { const c = Math.exp(-da * da / .5); w += .0065 * Math.sin(da * 11 / (.30 + .70 * v)) * c * sstep(.03, .3, v); w += .0065 * sstep(.62, .84, u) + .004 * sstep(.95, 1, u) * v; dy += half ? .035 * Math.exp(-da * da / .13) * v * v : -.028 * sstep(.8, 1, u) * v; }
      if (kur && Math.abs(Math.sin(a)) > .97) w -= .012 * v;
      return [Math.sin(a) * (sx + w), y0 - t + dy, Math.cos(a) * (sz + w) - .004 - (open && !half ? .012 * v : 0)]; };
    const Wt = (u, v) => { const x = Math.sin(ang(u)), y = lerp(y0, y1, v), l = sstep(-.55, .55, x), h = sstep(.99, .78, y), s = sstep(.6, .3, y) * .75; return [[ix.hips, 1 - h], [ix.thL, h * l * (1 - s)], [ix.thR, h * (1 - l) * (1 - s)], [l > .5 ? ix.shL : ix.shR, h * s]]; };
    const parts = [sheet(N, M, P, { wrap: !open, flip: true, weights: Wt, aux: (u, v) => [lerp(.95, .85, v), id, open && u > .99 ? len : v * len, len] })];
    if (!kur) parts.push(sheet(40, 6, (u, v) => { const a = u * 6.283, b = v * 6.283, tk = open ? Math.exp(-(dfr(a) ** 2) / .05) : 0, R = .0075 + .0022 * Math.sin(a * 5) + .006 * tk, sx = .153 * g + .003, sz = .116 * g + .003; return [Math.sin(a) * (sx + Math.cos(b) * R), y0 - .006 + Math.sin(b) * R * 1.8 + .004 * Math.sin(a * 2) - .008 * tk, Math.cos(a) * (sz + Math.cos(b) * R) - .004]; }, { wrap: true, weights: { bone: ix.hips }, aux: [.9, id, .3, 9] }));
    if (half) { // folded up to the waist: a second, shorter layer whose lower fold hangs in a curve and is tucked in at the front
      const len2 = .40; parts.push(sheet(N, 9, (u, v) => { const q = P(u, .02 + v * .80), a = ang(u), da = dfr(a), o = .006 + .009 * Math.sin(Math.PI * Math.min(1, v * .85)); return [q[0] + Math.sin(a) * o, q[1] + .05 * Math.exp(-da * da / .22) * v * v - .012 * Math.sin(a * 2 + 1) * v, q[2] + Math.cos(a) * o]; }, { flip: true, weights: (u, v) => Wt(u, v * .8), aux: (u, v) => [.95, id, v * len2 * .985, len2] })); }
    return merge(parts);
  });
}
const belt = fat => once('belt' + fat, () => { const g = 1 + fat * .1, sx = .1525 * (1 + fat * .07) + .004, sz = .112 * g + .004; const p = [sheet(36, 5, (u, v) => { const a = u * 6.283, V = [[-.004, .021], [.004, .02], [.004, 0], [.004, -.02], [-.004, -.021], [-.004, -.021]][Math.round(v * 5)]; return [Math.sin(a) * (sx + V[0]), .982 + V[1], Math.cos(a) * (sz + V[0]) - .003]; }, { wrap: true, flip: true, weights: { bone: ix.hips }, aux: [.95, 3, 0, 0] })];
  p.push(sheet(4, 3, (u, v) => { const x = (u - .5) * .062, y = .982 + (.5 - v) * .05, e = u === 0 || u === 1 || v === 0 || v === 1; return [x, y, sz + .002 + (e ? 0 : .006)]; }, { flip: true, weights: { bone: ix.hips }, aux: [1, 6, 0, 0] }));
  return merge(p); });
const kit = () => once('kit', () => { // officer: shoulder straps, badge, name bar, holster, pouch
  const p = [], box = (c, h, id, bone, ry = 0, o = {}) => p.push(rbox(c, h, id, bone, ry, o));
  for (const S of [1, -1]) { p.push(sheet(4, 6, (u, v) => { const x = S * lerp(.062, .182, v), z = -.018 + (u - .5) * .044 * (v < .08 ? .7 : 1), e = u === 0 || u === 1; return [x, lerp(1.482, 1.449, v ** 1.15) + (e ? -.004 : .003), z]; }, { flip: S < 0, weights: { bone: ix.chest }, aux: [.95, 1, 0, 0] })); for (let i = 0; i < 2; i++) p.push(blob([S * (.122 + i * .026), 1.471 - i * .007, -.018], [.0075, .003, .0075], 6, ix.chest)); }
  box([.076, 1.378, .0915], [.026, .0065, .0022], 6, ix.chest, .32); // name bar
  box([-.076, 1.378, .0915], [.022, .006, .002], 7, ix.chest, -.32);
  p.push(sheet(10, 3, (u, v) => { const a = u * 6.283, q = [0, .55, 1, 1][Math.round(v * 3)]; const y = 1.375 + Math.sin(a) * q * .027 * (Math.sin(a) < 0 ? 1.15 : 1), l = q * .021 * Math.cos(a); return [.2435 - (y - 1.375) * .55 - (1 - q * q) * -.003 - Math.abs(l) * .15, y, -.016 + l]; }, { wrap: true, flip: true, weights: { bone: ix.uaL }, aux: (u, v) => [1, 8, v, 0] })); // arm badge
  box([-.168, .90, -.005], [.017, .068, .030], 3, ix.hips); box([-.172, .945, .0], [.02, .02, .034], 3, ix.hips); box([.158, .955, .045], [.016, .034, .028], 3, ix.hips, .6); return merge(p);
});
function rbox(c, h, id, bone, ry = 0) { return sheet(16, 5, (u, v) => { const a = (u + 1 / 16) * 6.283, sq = t => Math.sign(t) * Math.min(1, Math.abs(t) * 1.414), V = [[0, 1], [.85, 1], [1, .85], [1, -.85], [.85, -1], [0, -1]][Math.round(v * 5)]; const x = sq(Math.cos(a)) * V[0] * h[0], z = sq(Math.sin(a)) * V[0] * h[2], C = Math.cos(ry), S = Math.sin(ry); return [c[0] + x * C + z * S, c[1] + V[1] * h[1], c[2] + z * C - x * S]; }, { wrap: true, weights: { bone }, aux: [.9, id, 0, 0] }); }
function blob(c, r, id, bone) { return sheet(8, 4, (u, v) => { const a = u * 6.283, b = v * Math.PI, q = Math.sin(b); return [c[0] + Math.cos(a) * q * r[0], c[1] + Math.cos(b) * r[1], c[2] + Math.sin(a) * q * r[2]]; }, { wrap: true, weights: { bone }, aux: [1, id, 0, 0] }); }
// draped cloth across the torso: pallu / dupatta / shoulder towel
function drape(kind, fem, fat) {
  return once('drape' + kind + fat, () => {
    const body = new Sdf(), W = fem ? .92 : 1; body.ell([0, 1.29, -.012], [.150 * W + .008, .165, .110], { k: .06 }).ell([0, 1.385, -.02], [.150 * W + .008, .062, .082], { k: .07 }).ell([0, 1.13, .002], [.14 * W, .17, .104], { k: .07 }).ell([0, .965, 0], [.168, .125, .125], { k: .06 }).cone([.03, 1.44, -.03], .046, [.165, 1.408, -.018], .056, { sym: 1, k: .04 }); body.ell([0, 1.09, .05 + fat * .02], [.12 + fat * .02, .125, .075 + fat * .02], { k: .08 }); if (fem) body.ell([.066, 1.265, .072], [.070, .076, .066], { sym: 1, k: .04 });
    const push = p => { const g = [0, 0, 0]; for (let i = 0; i < 6; i++) { const d = body.grad(p[0], p[1], p[2], .006, g); if (d > .021) break; for (let c = 0; c < 3; c++) p[c] += g[c] * (.022 - d); } return p; };
    const path = kind === 'pallu' ? [[-.17, 1.0, .02], [-.10, 1.06, .115], [.0, 1.20, .135], [.075, 1.36, .10], [.115, 1.475, -.02], [.10, 1.36, -.125], [.085, 1.15, -.135], [.082, .90, -.158], [.09, .56, -.182]] : kind === 'towel' ? [[.09, 1.17, .125], [.09, 1.30, .12], [.10, 1.40, .07], [.11, 1.478, -.02], [.10, 1.38, -.115], [.095, 1.25, -.13], [.095, 1.16, -.13]] : [[.12, 1.0, -.16], [.12, 1.2, -.14], [.115, 1.40, -.10], [.10, 1.475, -.02], [.075, 1.36, .10], [0, 1.27, .155], [-.075, 1.36, .10], [-.10, 1.475, -.02], [-.115, 1.40, -.10], [-.12, 1.2, -.14], [-.12, 1.0, -.16]];
    const c = new THREE.CatmullRomCurve3(path.map(q => new THREE.Vector3(...q))), hw = kind === 'pallu' ? .095 : kind === 'towel' ? .05 : .052, A = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), S = new THREE.Vector3();
    return sheet(20, 40, (u, v) => { c.getPoint(v, A); c.getTangent(v, T); N.set(A.x * .7, .02 + (A.y > 1.44 ? 1 : 0), A.z + .01).normalize(); S.crossVectors(T, N).normalize(); const gather = kind === 'pallu' ? lerp(1.15, .62, sstep(.1, .5, v)) + .45 * sstep(.55, 1, v) : 1, w = (u - .5) * 2 * hw * gather, fold = (kind === 'pallu' ? .0062 : .0055) * Math.sin(u * (kind === 'pallu' ? 30 : 24) + 1.6 * Math.sin(v * 7)) + .003 * Math.sin(v * 26 + u * 5) * sstep(.55, .8, v); const p = push([A.x + S.x * w, A.y + S.y * w, A.z + S.z * w]); return [p[0] + N.x * fold, p[1] + N.y * fold, p[2] + N.z * fold]; }, { weights: (u, v) => { c.getPoint(v, A); const h = sstep(1.0, 1.1, A.y), t = sstep(1.14, 1.28, A.y); return [[ix.hips, 1 - h], [ix.spine, h * (1 - t)], [ix.chest, h * t]]; }, aux: (u, v) => [.9, kind === 'pallu' ? 2 : 7, kind === 'pallu' ? v : 0, kind === 'pallu' ? 1.1 + Math.abs(u - .5) : 0] });
  });
}

// ---------- roles ----------
const C = h => new THREE.Color(h);
const SKIN = ['#7a5640', '#8a634a', '#966e52', '#a37a5c', '#7a5844', '#ae8767'], SHIRTS = ['#c9c3b4', '#7d94a8', '#a9b98f', '#c7a57a', '#8a4a40', '#4f6075', '#d8d2c2', '#6f7f5e'];
export function outfit(role, seed) {
  const r = rng(seed * 7919 + role.length * 131), pick = a => a[Math.floor(r() * a.length)], o = { head: Math.floor(r() * 4), hair: pick([0, 0, 1, 2]), mo: r() < .62 ? Math.floor(r() * 3) : -1, beard: false, fat: pick([0, 0, .5]), skin: pick(SKIN), a: '#888', b: '#555', c: '#a33', pat: 0, border: null, grey: 0, stub: r() * .7, height: .95 + r() * .09, wear: .3, torso: 'short', low: 'trousers', feet: 'bare', hat: null, extra: [] };
  if (role === 'officer') Object.assign(o, { head: 0, hair: 2, mo: 0, fat: 0, skin: '#8c664c', a: '#8d7449', b: '#7c6540', c: '#2c3a22', torso: 'rolled', low: 'trousers', cargo: 0, feet: 'boot', hat: 'beret', belt: true, extra: ['kit'], height: 1.03, stub: .35, wear: .35 });
  else if (role === 'poacher') { const v = seed % 3; Object.assign(o, [{ a: pick(['#5b5a45', '#6b5a48', '#4a5548']), b: '#4b4636', torso: 'rolled', low: 'trousers', cargo: 1, feet: 'shoe', hat: 'wrap', c: pick(['#8a3f2c', '#4a5a6a']) }, { a: pick(['#7a6a58', '#56606a', '#8a7a62']), b: pick(['#3d4f63', '#6a3f38', '#3f5a48']), torso: 'short', low: 'half', pat: 0, bpat: 1, hat: null, feet: 'bare', c: '#9a4a30' }, { a: pick(['#3f463c', '#4c4038']), b: '#3a3d3f', torso: 'long', low: 'trousers', cargo: 1, feet: 'shoe', hat: 'cap', c: '#33362c' }][v], { wear: .85, stub: .9, beard: v === 2 || (v === 0 && seed % 2 === 0) }); }
  else if (role === 'boss') Object.assign(o, { head: 3, hair: 0, mo: 1, fat: 1, skin: '#93694c', a: '#7e2f2a', b: '#26282c', torso: 'rolled', low: 'trousers', feet: 'shoe', belt: true, height: 1.03, wear: .15, grey: .3, stub: .5, extra: ['chain'] });
  else if (role === 'buyer') Object.assign(o, { head: 2, hair: 0, mo: -1, fat: .5, skin: '#b08a6a', a: '#c3ccd6', b: '#23262d', torso: 'long', low: 'trousers', feet: 'shoe', belt: true, wear: 0, stub: .15 });
  else { const v = role === 'villager' ? seed % 6 : [6, 7, 4, 6, 5][seed % 5], fem = v === 3 || v === 4 || v === 5; o.grey = r() < .35 ? .4 + r() * .6 : 0; o.wear = role === 'villager' ? .45 : .15;
    if (fem) Object.assign(o, { fem: true, head: 4 + Math.floor(r() * 2), hair: v === 3 ? 4 : 5, mo: -1, stub: 0, height: .90 + r() * .06, fat: pick([0, .5]) });
    if (v === 0) Object.assign(o, { a: pick(SHIRTS), b: '#d9d4c4', border: pick(['#b8892f', '#7a2a2a', '#2f4f7a']), low: 'long', torso: 'short' });
    else if (v === 1) Object.assign(o, { b: pick(['#3d4f73', '#6a3f38', '#3f6048', '#7a6a3a']), bpat: 1, low: 'half', torso: 'bare', c: '#d2c6ac', extra: ['towel'] });
    else if (v === 2) Object.assign(o, { a: pick(SHIRTS), pat: 1, b: '#d5cfbd', border: '#46702f', low: 'half', torso: 'short', hat: r() < .6 ? 'wrap' : null, c: '#d8ceb6' });
    else if (v === 3 || v === 5) Object.assign(o, { a: pick(['#7a2333', '#2c5a50', '#8a5a1f', '#33406e']), b: pick(['#a8432f', '#28705f', '#8c2a50', '#c08a2a', '#37539a']), border: '#c39a3c', low: 'sari', torso: 'blouse', extra: ['pallu'] });
    else if (v === 4) Object.assign(o, { a: pick(['#b04a5a', '#3a7a86', '#c98a3a', '#6a4a8a']), b: pick(['#d8cdb8', '#3a3140', '#7a2a3a']), c: pick(['#e0c9a0', '#8a2a4a']), low: 'churidar', torso: 'kurta', pat: 3, extra: ['dupatta'] });
    else Object.assign(o, { a: pick(SHIRTS), b: pick(['#2b3342', '#4b4438', '#33302e']), pat: pick([0, 1, 2]), torso: v === 7 ? 'long' : 'short', low: 'trousers', feet: 'shoe', belt: v === 7 }); }
  return o;
}
function assemble(o) {
  const key = [o.head, o.hair, o.mo, o.beard, o.fat, o.torso, o.low, o.feet, o.hat, o.cargo, o.belt, o.fem, o.extra].join('|');
  return once('G' + key, () => {
    const p = [head(o.head), hands(), feet(o.feet)]; p.push(hair(o.hat ? 9 : o.hair, o.head)); if (o.mo >= 0) p.push(facial(o.mo, o.head)); if (o.beard) p.push(facial(3, o.head)); if (o.hat) p.push(hat(o.hat));
    p.push(torso(o.torso, o.fat, !!o.fem)); if (o.torso !== 'long') p.push(arms({ rolled: .6, bare: .40, blouse: .22 }[o.torso] ?? .30));
    if (o.low === 'trousers') p.push(trousers(o.fat, o.cargo ? 1 : 0, 0)); else if (o.low === 'churidar') p.push(trousers(o.fat, 0, 1), wrap('kurta', o.fat)); else { p.push(wrap(o.low, o.fat)); if (o.low !== 'sari') p.push(legs()); }
    if (o.fem && o.torso === 'blouse') p.push(torso('bare', o.fat, true));
    if (o.belt) p.push(belt(o.fat)); if (o.extra.includes('kit')) p.push(kit()); for (const d of ['pallu', 'dupatta', 'towel']) if (o.extra.includes(d)) p.push(drape(d, !!o.fem, o.fat));
    if (o.extra.includes('chain')) p.push(tube([[.05, 1.475, .01, .003], [.045, 1.42, .085, .003], [.015, 1.375, .108, .003], [-.015, 1.375, .108, .003], [-.045, 1.42, .085, .003], [-.05, 1.475, .01, .003]], 6, { segs: 20, weights: { bone: ix.chest }, aux: [1, 6, 1, 0] }));
    if (globalThis.DBG) console.warn(key, p.map(q => q.idx.length / 3 | 0).join(' ')); return toGeometry(merge(p));
  });
}
// Cloth creases as a height field in rest space; the shader takes its slope. k: 1 shirt body, 2 sleeve, 3 trousers, 4 hanging cloth, 5 head cloth
const FOLD_GLSL = /* glsl */`
vec2 armUV(vec3 p){ vec2 q = vec2(abs(p.x)-.176, p.y-1.395); return vec2(atan(p.z+.018, dot(q, vec2(.853,.5215))), dot(q, vec2(.5215,-.853))); }
float rdg(float x){ x = .5+.5*sin(x); return x*x; }
float fold(vec3 p, float k, float n){
  float ax = abs(p.x), a = atan(p.x, p.z);
  if (k < 1.5) return (1.-smoothstep(.13,.175,ax)) * (rdg(a*8. + n*11. + 1.8*sin(p.y*13.+a))*smoothstep(1.24,1.0,p.y)*.0058 + rdg((ax*1.1-(1.36-p.y)*.75)*72. + n*9.)*smoothstep(.05,.13,ax)*smoothstep(1.08,1.27,p.y)*smoothstep(1.43,1.36,p.y)*.0042 + rdg(p.y*46. + a*2. + n*12.)*.0020*smoothstep(1.40,1.28,p.y));
  if (k < 2.5) { vec2 u = armUV(p); return smoothstep(.176,.222,ax)*(rdg(u.y*78. + 1.7*sin(u.x*1.+n*8.) + n*4.)*exp(-pow((u.y-.25)/.085,2.))*.0052 + rdg(u.y*38. + 2.*u.x + n*10.)*.0026 + rdg(u.y*62.-u.x*1.4+n*5.)*exp(-pow((u.y-.07)/.05,2.))*.0036); }
  if (k < 3.5) { float l = atan(ax-.1, p.z+.01); return rdg(p.y*82. + 2.*sin(l+n*7.))*exp(-pow((p.y-.49)/.085,2.))*.0050 + rdg(p.y*96. + 2.3*sin(l+n*8.) + n*6.)*smoothstep(.36,.15,p.y)*.0056 + rdg((p.y+ax*.9)*66. + n*8.)*exp(-pow((p.y-.86)/.075,2.))*.0050 + rdg(l*2. + p.y*9. + n*9.)*.0034; }
  if (k < 4.5) return rdg(a*17. + n*9. + 1.3*sin(p.y*7.))*.0030 + rdg(p.y*24. + a*3. + n*12.)*.0024;
  if (k > 5.5) return rdg(p.x*60. + p.z*25. + n*9.)*.0012;
  return rdg(p.y*330. + 2.5*sin(a*3.+n*9.) + a*2.)*.0022 + rdg(p.y*150. - a*3. + n*8.)*.0028;
}`;
function material(o, seed) {
  const r = rng(seed + 99), u = { uMo: { value: o.mo >= 0 ? [.027, .031, .024][o.mo] : 0 }, uSkin: { value: C(o.skin) }, uA: { value: C(o.a) }, uB: { value: C(o.b) }, uC: { value: C(o.c) }, uBorder: { value: C(o.border || '#000') }, uP: { value: new THREE.Vector4(o.pat, o.bpat || 0, o.border ? 1 : 0, o.wear) }, uF: { value: new THREE.Vector4(o.stub, o.grey, o.fem ? 1 : 0, r() * 9) } };
  return surfaceMaterial({ color: 0xffffff, roughness: .8, side: THREE.DoubleSide }, { head: 'uniform vec3 uSkin,uA,uB,uC,uBorder; uniform vec4 uP,uF; uniform float uMo;\n' + HAIRLINE_GLSL + FOLD_GLSL, main: /* glsl */`
    float id = floor(vAux.y + .5); vec3 p = vRest; vec4 n1 = triV(tNoise, p + uF.w, tw, 1.7), n2 = triV(tNoise, p + uF.w, tw, 7.);
    if (id < .5) {
      vec2 a, b; float near = sat(1.3 - length(fwidth(p))*260.); vec3 g = tri(tHide, p, tw, 34., a), gn = tri(tNoise, p + uF.w, tw, 9., b); grad = (g*.045 + gn*.07)*near;
      vec4 n3 = triV(tNoise, p + uF.w*1.7, tw, 22.);
      col = uSkin * mix(.90, 1.09, n1.z*.45 + n2.w*.55) * mix(1., mix(.93, 1.05, n3.w), near) * mix(vec3(1.), vec3(1.06,.97,.94), smoothstep(.4,.7,n2.z)); rgh = mix(.54, .68, n2.w*.6 + n3.z*.4);
      if (vAux.z > .6) { float ax = abs(p.x), F = uF.z;
        float lipD = length(vec2(ax/.0235, (p.y-1.5686)/(.0088 - ax*.12))); float lip = smoothstep(1.18,.72, lipD) * step(.066,p.z); col = mix(col, mix(uSkin*vec3(.92,.70,.66), vec3(.27,.085,.070), .05 + .30*F), lip*.75); rgh = mix(rgh,.46,lip); grad += vec3(cos(p.x*1900.+n3.z*9.)*.05,0.,0.)*lip*near;
        col *= 1. - .45*smoothstep(.0014,.0003,abs(p.y-1.5695+ax*ax*2.0))*smoothstep(.025,.019,ax)*step(.066,p.z);
        float by = 1.6550 + .0040*sin(min(1.,(ax-.0110)/.0385*1.25)*2.) - .0085*smoothstep(.0332,.0465,ax); col = mix(col, col*.42, smoothstep(.0060,.0012,abs(p.y-by)*(1.+.7*F))*smoothstep(.009,.015,ax)*smoothstep(.051,.040,ax)*step(.035,p.z)*.75);
        float eye = smoothstep(1.7,.5, length(vec2((ax-.0305)/.021,(p.y-1.632)/.0125)))*step(.04,p.z); col *= mix(vec3(1.), vec3(.88,.82,.81), eye); col *= 1. - .55*smoothstep(1.,.2,length(vec3((ax-.0064)/.0040,(p.y-1.5945)/.0030,(p.z-.092)/.0075)));
        float bw = smoothstep(1.606,1.586,p.y - max(0.,ax-.035)*.9)*smoothstep(1.500,1.522,p.y)*smoothstep(-.02,.012,p.z)*(1.-lip); float dots = mix(.62, .50+.30*n3.w, near); col = mix(col, col*vec3(.46,.48,.52), bw*uF.x*dots);
        float warm = smoothstep(1.5,.2,length(vec2((ax-.043)/.022,(p.y-1.604)/.018)))*step(.02,p.z) + smoothstep(1.4,.3,length(vec2(ax/.014,(p.y-1.602)/.010)))*step(.08,p.z); col *= mix(vec3(1.), vec3(1.07,.96,.92), sat(warm)); rgh -= .09*smoothstep(.03,.0,ax)*step(1.59,p.y)*step(.05,p.z);
        if (uMo > 0.) { float mc = 1.5815 - 6.*ax*ax; col = mix(col, vec3(.020,.015,.013), smoothstep(.0068,.0045,abs(p.y-mc))*smoothstep(uMo+.002,uMo-.004,ax)*step(.05,p.z)*.88); } float hl = p.y - hairline(abs(atan(p.x, p.z+.012)), F); col = mix(col, vec3(.30,.012,.016), F*smoothstep(.0040,.0032,length(p.xy-vec2(0.,1.6665)))*step(.05,p.z)); float scalp = smoothstep(-.007,.007, hl + .0065*(1.-F) + .003*F + (n3.w-.5)*.022 + (n2.w-.5)*.010); col = mix(col, vec3(.022,.017,.015), scalp*.93); rgh = mix(rgh,.7,scalp);
        float wr = uF.y * sat(1.3 - length(fwidth(p))*380.); grad.y += (.012+wr*.30)*cos(p.y*800.+sin(p.x*70.)*1.5)*smoothstep(1.662,1.675,p.y)*(1.-scalp)*step(.05,p.z)*near;
      } else if (vAux.z > .2) { col *= vec3(1.05,.93,.90); }
      else if (abs(p.x) > .38 && p.y < .95) { float palm = smoothstep(.15,.65,-vRestN.x*sign(p.x)); col = mix(col, mix(col, vec3(.42,.25,.185), .55), palm*smoothstep(.945,.905,p.y)); float kn = smoothstep(.55,.75,n3.z); col *= mix(1., .86, kn*(1.-palm)); }
      col *= mix(vec3(.74,.58,.52), vec3(1.), AO);
    } else if (id < 1.5 || (id > 1.5 && id < 2.5) || (id > 6.5 && id < 7.5)) {
      bool A = id < 1.5, Cc = id > 6.5; vec3 base = A ? uA : Cc ? uC : uB; float pat = A ? uP.x : Cc ? 0. : uP.y; float ang = atan(vRestN.x, vRestN.z);
      vec2 arm = armUV(p); bool onArm = A && abs(p.x) > .176 && p.y < 1.46; vec2 s = onArm ? vec2(arm.x*.048, arm.y) : vec2(mix(atan(p.x, p.z+.02)*.14, p.x*1.1, smoothstep(1.26,1.40,p.y)), p.y); float aa = length(fwidth(p))*.7+.0002, ks = A ? 34. : 19.; bool wrapC = !A && !Cc && vAux.w > .2;
      if (pat > .5 && pat < 1.5) { vec2 k = abs(fract(s*ks)-.5); vec2 l = smoothstep(.27+aa*ks,.27-aa*ks,k); base = mix(base, base*vec3(.42,.45,.52), l.x*.55); base = mix(base, base*vec3(.40,.42,.5), l.y*.55); vec2 k2 = abs(fract(s*ks+.5)-.5); base = mix(base, vec3(.75,.70,.6), max(smoothstep(.035+aa*ks,.035,k2.x),smoothstep(.035+aa*ks,.035,k2.y))*.38); }
      else if (pat > 1.5 && pat < 2.5) base = mix(base, base*.45, smoothstep(.16+aa*30.,.10,abs(fract(s.x*42.)-.5))*.8);
      else if (pat > 2.5) { vec2 c = fract(s*26.)-.5; base = mix(base, vec3(.72,.62,.42), smoothstep(.16+aa*ks,.10,length(c))*.75); }
      if (!A && !Cc && uP.z > .5 && vAux.w < 5.) { float e = vAux.w > 1.05 ? .5 - (vAux.w-1.1) : (vAux.w - vAux.z); float w = vAux.w > 1.05 ? .085 : .030; float bd = smoothstep(w+.004,w,e); if (vAux.w > 1.05) bd = max(bd, smoothstep(.93,.935,vAux.z)); base = mix(base, uBorder*(.85+.25*step(.5,fract(p.x*90.+p.z*90.))), bd*.9); }
      float weave = sat(1.2 - length(fwidth(p))*2200.); vec3 q = p*5200.; grad += vec3(cos(q.x), cos(q.y), cos(q.z))*.10*weave;
      vec2 h; vec3 g = tri(tNoise, p*vec3(1.,.55,1.) + uF.w, tw, 2.6, h); grad += g*.22; vec3 g2 = tri(tNoise, p.yxz*vec3(1.6,.8,1.)+uF.w, tw.yxz, 5., h).yxz; grad += g2*.09;
      float fk = Cc ? (vAux.z > 2.5 ? 6. : vAux.z > 1.5 ? 5. : 4.) : A ? (onArm ? 2. : 1.) : wrapC ? 4. : 3., fn = n1.z, f0 = fold(p,fk,fn), fe = .0015; vec3 fg = vec3(fold(p+vec3(fe,0.,0.),fk,fn), fold(p+vec3(0.,fe,0.),fk,fn), fold(p+vec3(0.,0.,fe),fk,fn)) - f0; grad += fg/fe*1.75*mix(1.,.6,step(8.,vAux.z)); float val = sat(f0/.0065);
      col = base * mix(.88, 1.06, n1.z) * mix(.93,1.04,n2.w) * mix(.84, 1.05, val); float dirt = uP.w * sat(smoothstep(.8,.1,p.y)*.75 + smoothstep(.45,.85,n1.w)*.45); col = mix(col, vec3(.13,.075,.042), dirt*.62);
      if (A) { col = mix(col, col*.62, uP.w*smoothstep(1.27,1.36,p.y)*smoothstep(.45,.65,n2.z)*.5); if (vAux.z > 8. && vAux.z < 9.5) { col = mix(base, vec3(.35,.31,.25), .35)*.9; rgh = .45; } else col *= 1. - .35*smoothstep(.0016,.0006,abs(p.x-.0125))*step(0.,p.z)*step(abs(p.x),.03)*step(p.y,1.44); }
      if (vAux.z < 8.) rgh = .88; col *= mix(.5,1.,AO); if (!gl_FrontFacing) col *= .6;
    } else if (id < 3.5) { float dust = smoothstep(.14,.0,p.y)*.5 + .15; vec3 lea = vAux.z > .8 ? vec3(.030,.026,.024) : uF.z > .5 ? vec3(.10,.04,.025) : vec3(.060,.032,.018); col = lea*mix(.7,1.3,n2.z); col = mix(col, vec3(.21,.12,.07), dust*smoothstep(.40,.7,n1.z*.5+n2.w*.5)); rgh = mix(.36,.72,n2.w); vec2 a; grad = tri(tHide,p,tw,9.,a)*.16; col *= mix(.5,1.,AO); }
    else if (id < 4.5 || (id > 8.5 && id < 9.5)) { float ff = sat(1.4-length(fwidth(p))*300.), tone = id > 8. ? vAux.w : n2.w; col = mix(vec3(.0100,.0080,.0078), vec3(.034,.024,.019), tone*tone); float gr = uF.y*smoothstep(.72-uF.y*.5,.80-uF.y*.45,tone); col = mix(col, vec3(.34,.33,.32), gr*.85); col = mix(col, uSkin*.5, uF.z*smoothstep(.0022,.0008,abs(p.x))*step(1.70,p.y)*smoothstep(-.06,-.02,p.z)*step(id,5.)); rgh = mix(.50,.66,tone);
      if (id < 5.) { vec3 q = p*vec3(620.,260.,620.); grad = vec3(cos(q.x+n2.z*20.),0.,cos(q.z+n2.z*20.))*.30*ff*(1.-.85*uF.z); col *= .8; } else col *= mix(.72,1.12,vAux.z); col *= mix(.45,1.,AO); }
    else if (id < 5.5) { vec2 e = vAux.zw; float d = length(e - vec2(.09*sign(p.x),0.) - vec2(0.,.055)); col = mix(vec3(.30,.262,.235), vec3(.22,.12,.095), smoothstep(.5,1.,abs(e.x))); float ir = smoothstep(.45,.41,d); col = mix(col, mix(vec3(.042,.019,.010), vec3(.012,.007,.005), smoothstep(.20,.40,d)), ir); col *= 1.-.95*smoothstep(.17,.14,d); float rim = length(vec2(e.x, e.y/(e.y>0.?.324:.254))); col = mix(col, e.y > 0. ? vec3(.018,.011,.009) : uSkin*.55, smoothstep(.84,.97,rim)); col *= mix(1.,.50,smoothstep(.05,.30,e.y)); rgh = .22; AO = .8; }
    else if (id < 6.5) { col = vAux.z > .5 ? vec3(.80,.52,.16) : vec3(.62,.50,.27); met = 1.; rgh = .30 + .2*n2.z; }
    else if (id > 9.5) { col = vec3(.74,.71,.60); rgh = .7; }
    else { float v = vAux.z; col = v > .72 ? vec3(.62,.47,.10) : v > .3 ? vec3(.035,.10,.045) : vec3(.62,.47,.10); rgh = .75; }
  `, post: /* glsl */`
    if (id < .5) { float sk = dot(reflectedLight.directDiffuse, vec3(.333)) / max(dot(diffuseColor.rgb, vec3(.333)), 1e-3); float tm = smoothstep(.0,.10,sk)*smoothstep(.85,.15,sk); reflectedLight.directDiffuse *= mix(vec3(1.), vec3(1.18,.98,.92), tm); reflectedLight.indirectDiffuse *= vec3(1.03,1.,.98); reflectedLight.directSpecular *= .75; }
    else if (id > 8.5 && id < 9.5 || abs(id - 4.) < .4) reflectedLight.indirectSpecular *= .55;
  ` }, u, 'hum');
}

// ---------- animation ----------
const V = () => new THREE.Vector3(), t1 = V(), t2 = V(), t3 = V(), t4 = V(), tm = new THREE.Matrix4(), tm2 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const O0 = V(), HD = [1, -1].map(S => new THREE.Vector3(S * Math.sin(.425), -Math.cos(.425), .02).normalize());
const vv = (a, s = 1) => new THREE.Vector3(a[0] * s, a[1], a[2]);
export function createHuman({ role = 'villager', seed = 1 } = {}) {
  const o = outfit(role, seed), G = assemble(o), mat = material(o, seed), root = new THREE.Group(), rig = new THREE.Group(), R = rng(seed * 31 + 7); root.name = 'human-' + role; root.add(rig); rig.scale.setScalar(o.height); const sc = o.height;
  const bones = BN.map(b => { const x = new THREE.Bone(); x.name = b[0]; return x; }); BN.forEach((b, i) => { const p = b[1] < 0 ? [0, 0, 0, 0, 0] : BN[b[1]]; bones[i].position.set(b[2] - p[2], b[3] - p[3], b[4] - p[4]); if (b[1] >= 0) bones[b[1]].add(bones[i]); });
  const skel = new THREE.Skeleton(bones, BN.map(b => new THREE.Matrix4().makeTranslation(-b[2], -b[3], -b[4]))), b = n => bones[ix[n]]; rig.add(bones[0]);
  const lod = new THREE.LOD(), mk = g => { const m = new THREE.SkinnedMesh(g, mat); m.bindMatrix.identity(); m.bindMatrixInverse.identity(); m.bind(skel, new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 1.5); m.computeBoundingSphere = () => {}; return m; };
  lod.addLevel(mk(G.near), 0); lod.addLevel(mk(G.far), 13, .1); rig.add(lod);
  const muzzle = new THREE.Object3D(); root.add(muzzle); const held = {}; let cur = null;
  const s = { speed: 0, turn: 0, aim: false, aimPitch: 0, crouch: false, dead: false, seated: null, cheer: false, fire: false, weapon: null, steer: 0, ground: null, look: 0 };
  const gait = new Gait(root, [1, -1].map((S, i) => ({ home: vv(AN, S * .92).multiplyScalar(sc), phase: i * .5 })), { stride: v => (v < 2 ? .75 + v * .42 : 1.0 + v * .36) * sc, duty: v => lerp(.62, .36, sstep(1.6, 3.6, v)), lift: v => lerp(.075, .16, sstep(1.6, 4, v)) * sc, step: .34, slack: .09 * sc });
  const legR = [1, -1].map(S => ({ a: vv(HP, S), b: vv(KN, S), c: vv(AN, S), pole: Z.clone() })), chestRest = vv([BN[ix.chest][2], BN[ix.chest][3], BN[ix.chest][4]]), armR = [1, -1].map(S => ({ a: vv(SH, S).sub(chestRest), b: vv(EL, S).sub(chestRest), c: vv(WR, S).sub(chestRest), pole: new THREE.Vector3(0, 0, -1) })), LA = armR[0].a.distanceTo(armR[0].b), LB = armR[0].b.distanceTo(armR[0].c);
  let time = R() * 50, w = 0, run = 0, spd = 0, aim = 0, cr = 0, dead = 0, seat = 0, cheer = 0, rec = 0, first = true, pitch = 0, trn = 0, look = 0, wepW = 0, st = 0, blinkSway = R() * 6; const face = R() < .6 ? 1 : -1, twist = (R() - .5) * .8, M = { chest: new THREE.Matrix4(), inv: new THREE.Matrix4() }, hold = new THREE.Group(); rig.add(hold);
  const mt = [V(), V()], mp = [V(), V()];
  function pose(dt) {
    time += dt; const t = time, jump = first ? 1e9 : 1, D = x => first ? 1 : x; const dp = (a, c, r) => first ? c : damp(a, c, r, dt);
    spd = dp(spd, s.speed, 9); const sp = Math.abs(spd); w = dp(w, sstep(.1, 1.1, sp), 9); run = dp(run, sstep(1.9, 3.8, sp), 7); trn = dp(trn, s.turn, 6); look = dp(look, clamp(s.look || 0, -1.1, 1.1), 5);
    aim = dp(aim, s.aim && s.weapon && !s.dead ? 1 : 0, 11); pitch = dp(pitch, s.aimPitch || 0, 18); cr = dp(cr, s.crouch && !s.dead && !s.seated ? 1 : 0, 8); seat = s.seated ? 1 : 0; cheer = dp(cheer, s.cheer && !s.dead ? 1 : 0, 6); wepW = dp(wepW, s.weapon && !s.dead ? 1 : 0, 9); st = dp(st, s.steer || (seat && root.parent?.userData.steer) || 0, 14);
    if (s.dead) dead = first ? 1 : Math.min(1, dead + dt / 1.25); else dead = 0; rec = Math.max(0, rec - dt * 5.5);
    const buck = sstep(0, .38, dead), fall = sstep(.2, .86, dead) ** 1.6, lv = 1 - buck, back = face > 0;
    gait.update(dt, s.dead || seat ? 0 : s.speed, s.dead || seat ? 0 : s.turn, seat ? null : s.ground); const ph = gait.t * Math.PI * 2, F = gait.feet, gy = s.ground && !seat ? Math.min(F[0].gy, F[1].gy) / sc : 0, br = Math.sin(t * 1.7) * lv, bike = s.seated === 'bike' ? 1 : 0;
    // hips
    const hips = b('hips'), idle = (1 - w) * lv, shift = Math.sin(t * .42 + blinkSway) * .014 * idle, bob = -Math.abs(Math.sin(ph)) * 0 + Math.cos(ph * 2 - lerp(.6, 2.2, run)) * lerp(.016, .034, run) * w;
    let hy = .95 - .018 - .02 * w - .012 * run + bob + gy - cr * .34, hz = -cr * .06; let rx = 0, ry = Math.sin(ph - .4) * lerp(.08, .13, run) * w, rz = -Math.cos(ph - .3) * .035 * w + shift * 1.5;
    if (seat) { hy = .035 + .95 - HP[1] + .055; hz = bike ? -.02 : .03; rx = bike ? .18 : -.22; ry = rz = 0; }
    ry += -aim * (s.weapon === 'rifle' ? .42 : .12) * (1 - seat);
    hips.position.set(shift + Math.sin(ph) * .012 * w, hy, hz); e1.set(rx + cr * .18, ry, rz, 'YXZ'); hips.quaternion.setFromEuler(e1);
    if (dead > 0) { hips.position.y -= buck * .26 * (1 - fall); hips.position.lerp(t1.set(twist * .1, back ? .118 : .108, back ? -.30 : .34), fall); q1.setFromEuler(e1.set(back ? -1.5 : 1.5, twist * .35, 0, 'YXZ')); hips.quaternion.slerp(q1, fall); }
    // torso and head
    const lean = lerp(.015, .035, w) + .15 * run + cr * .35 + (bike ? .34 : 0) - rec * .05, cy = -Math.sin(ph - .4) * lerp(.10, .2, run) * w * (1 - aim * .8) - aim * (s.weapon === 'rifle' ? .22 : .05) * (seat ? 1.2 : 1);
    b('spine').rotation.set(lean * .5 + br * .004 + buck * .28 * (1 - fall) + (back ? .06 : -.05) * fall, cy * .5, -rz * .6); b('chest').rotation.set(lean * .5 + br * .008 - aim * pitch * .45 + (seat && !bike ? .16 : 0), cy * .5, -rz * .5 + twist * .12 * fall);
    const hyaw = -(ry + cy) * lv + look * (1 - aim) + idle * (1 - aim) * .22 * Math.sin(t * .31 + blinkSway) * Math.sin(t * .13), hp = -(rx + lean + cr * .18) * .85 * lv - aim * pitch * .5 + aim * (s.weapon === 'rifle' ? .24 : .05) + (seat && !bike ? .05 : 0);
    b('neck').rotation.set(hp * .45 + buck * .2 * (1 - fall), hyaw * .45, 0); b('head').rotation.set(hp * .55 + (back ? .02 : -.1) * fall, hyaw * .55 + fall * twist * 1.2 + (back ? 0 : .9 * fall), -aim * (s.weapon === 'rifle' ? .20 : 0) + fall * twist * .2);
    for (const n of ['hips', 'spine', 'chest']) b(n).updateMatrix(); M.chest.copy(b('hips').matrix).multiply(b('spine').matrix).multiply(b('chest').matrix); M.inv.copy(M.chest).invert();
    // legs
    for (let i = 0; i < 2; i++) {
      const S = i ? -1 : 1, n = i ? 'R' : 'L', f = F[i], A = t1.copy(legR[i].a); A.y -= .95; A.applyMatrix4(b('hips').matrix); const T = t2.copy(f.pos).divideScalar(sc), P = t3.set(S * (.12 + cr * .35), 0, 1); let foot = 0, toe = 0, yaw = S * .14;
      if (seat) { if (bike) { T.set(S * .185, -.375, -.03); P.set(S * .55, .35, 1); foot = .1; } else { T.set(S * .115 + (i ? .02 : 0), -.27, .53 + (i ? .04 : 0)); P.set(S * .28, 1, .3); foot = -.38; } yaw = S * .1; }
      else {
        const sw = f.sw, H = w; if (sw >= 0) { foot = (lerp(.75, 1.15, run) * Math.sin(Math.PI * Math.min(1, sw * 1.5 + .12)) * (sw < .6 ? 1 : 0.2) - .32 * sstep(.55, .95, sw) * (1 - run)) * H; T.y += run * .10 * Math.sin(Math.PI * Math.min(1, sw * 1.3)) * H; } else { const pu = sstep(lerp(.62, .5, run), 1, f.st); foot = (pu * lerp(.62, .8, run) - .28 * sstep(.16, 0, f.st) * (1 - run)) * H; T.y += pu * .075 * H; T.z += pu * .02 * H; toe = -pu * .5 * H; }
        if (cr > .01 && i) { T.z -= cr * .22 * (1 - w); T.y += cr * .1 * (1 - w); foot += cr * .75 * (1 - w); toe -= cr * .6 * (1 - w); } else if (cr > .01) T.z += cr * .12 * (1 - w);
        if (aim > .01) { T.z += aim * (i ? -.10 : .12) * (1 - w) * (s.weapon === 'rifle' ? 1 : .5); T.x += S * aim * .035 * (1 - w); if (i) yaw -= aim * .45 * (s.weapon === 'rifle' ? 1 : .4); }
        if (dead > 0) { const u = (i ? twist > 0 : twist <= 0) ? 1 : 0; T.lerp(t4.set(S * (.13 + .07 * u) + twist * .25, back ? .075 : .075, (back ? 1 : -1) * (.50 - .13 * u)), sstep(.3, .9, dead)); P.lerp(t4.set(S * (.6 + u * .8), back ? 1 : .15, back ? .15 : -.1), buck).normalize(); foot = lerp(foot, back ? -.95 : 1.35, fall); yaw = lerp(yaw, S * (back ? .75 : .3), fall); }
      }
      const E = ik2(b('th' + n), b('sh' + n), legR[i], A, T, P.normalize()); const B = b('ft' + n); B.position.copy(E); B.quaternion.setFromEuler(e1.set(foot, yaw, 0, 'YXZ')); b('to' + n).rotation.x = toe;
    }
    // weapon placement in rig space
    const W = s.weapon, rifle = W === 'rifle'; if (cur !== W) { for (const k in held) held[k].visible = false; if (W) { if (!held[W]) hold.add(held[W] = weaponMesh(W)); held[W].visible = true; } cur = W; }
    hold.visible = !!W && (!s.dead || true); const shR = t1.copy(armR[1].a).applyMatrix4(M.chest);
    if (W && !(s.dead && fall > 0 && hold.userData.dropped)) {
      const sway = Math.sin(t * 1.3) * .003, aP = t2, aQ = q1.setFromEuler(e1.set(-pitch - rec * (rifle ? .07 : .16) + sway, sway * .6, 0, 'YXZ')), cQ = q2;
      if (rifle) { aP.set(shR.x + .055, shR.y + .105, shR.z + .075).add(t3.set(0, 0, -rec * .055)); const wk = Math.sin(ph) * .02 * w; t4.set(-.10, 1.055 - .95, .165).applyMatrix4(b('hips').matrix); t4.y += wk; cQ.setFromEuler(e1.set(-.52 + run * .25, 1.0 - run * .15, .25, 'YXZ')); }
      else if (W === 'pistol') { aP.set(-.045, shR.y + .13, shR.z + .48).add(t3.set(0, pitch * .42, -rec * .045 - Math.abs(pitch) * .06)); t4.set(-.235, .86 - .95 + .05, .10 + Math.sin(ph) * .16 * w).applyMatrix4(b('hips').matrix); cQ.setFromEuler(e1.set(1.15 - Math.sin(ph) * .3 * w, .1, 0, 'YXZ')); }
      else { aP.set(-.24, shR.y - .02, shR.z + .42); t4.set(-.27, shR.y - .20, shR.z + .34); cQ.setFromEuler(e1.set(-.25 + Math.sin(ph) * .06 * w, .05, 0, 'YXZ')); aQ.setFromEuler(e1.set(-pitch, 0, 0)); }
      const a2 = rifle ? sstep(0, 1, aim) : aim; hold.position.lerpVectors(t4, aP, a2); hold.quaternion.copy(cQ).slerp(aQ, a2);
    } else if (W && s.dead) { hold.position.y = Math.max(.03, hold.position.y - dt * 2.2); hold.quaternion.slerp(q1.setFromEuler(e1.set(0, 1.1, 1.5)), 1 - Math.exp(-6 * dt)); }
    hold.userData.dropped = s.dead && buck > .5; if (first && s.dead) { hold.position.set(-.55, .03, .2); hold.quaternion.setFromEuler(e1.set(0, 1.1, 1.5)); }
    hold.updateMatrix();
    // arms: hand targets are in chest space
    for (let i = 0; i < 2; i++) {
      const S = i ? -1 : 1, n = i ? 'R' : 'L', r = armR[i], sw = Math.sin(ph + (i ? 0 : Math.PI) + .15) * lerp(.36, .58, run) * w - .12 * run, a = sw - .03 + lean * -.6 * (1 - w) + br * .006, bend = lerp(.34 + .06 * i, .32, w) + run * 1.25 + Math.max(0, sw) * .3, ab = lerp(.035, .06, w) + .01 * br + run * .08; let curl = .35 + run * .5;
      const T = mt[i], P = mp[i]; T.set(S * Math.sin(ab) * LA + S * .010, -Math.cos(a) * LA * Math.cos(ab), Math.sin(a) * LA); const fb = a + bend; T.x += S * LB * (.02 - run * .30); T.y += -Math.cos(fb) * LB; T.z += Math.sin(fb) * LB; T.add(r.a); P.set(S * .25, -.1, -1);
      const toChest = v => v.applyMatrix4(M.inv);
      if (cheer > .001) { const point = s.cheer === 'point', up = point ? (i ? 1 : 0) : 1; const wv = Math.sin(t * 7 + i * 1.2); t2.set(S * (point ? .12 : .16 + .05 * wv), point ? .02 : .44 + .04 * wv, point ? .5 : .10).add(r.a); T.lerp(t2, cheer * up); P.lerp(t3.set(S * 1, point ? -1 : -.1, point ? -.2 : -.35), cheer * up); if (up) curl = lerp(curl, point ? .5 : .2, cheer); }
      if (seat && !(W && aim > .3 && i)) { const ud = root.parent?.userData; if (bike && ud?.grips) { t2.set(0, .034, -.078).applyQuaternion(ud.barQ).add(ud.grips[i]).divideScalar(sc); } else if (bike) t2.set(S * .335 * Math.cos(st), .248, .435 - S * st * .33); else { const g = S * 1.05 + 0, A = Math.PI / 2 - g + 0, ang = A + st * 1.1 * -1, wr = .185; t2.set(-(-Math.cos(ang) * wr), .335 + Math.sin(ang) * wr * .82, .40 + Math.sin(ang) * wr * -.45 * -1); t2.z -= .055; t2.y -= .01; } T.copy(toChest(t2)); P.set(S * .8, -1, -.35); curl = 1.25; }
      else if (W && (i || (rifle || (W === 'pistol' && aim > .02)))) { const g = held[W].userData.grips[i]; t2.copy(g.p).applyMatrix4(hold.matrix); const k = i ? wepW : rifle ? wepW : aim; toChest(t2); T.lerp(t2, k); t3.copy(g.pole); P.lerp(t3, k); curl = lerp(curl, g.curl, k); }
      if (dead > 0) { t2.set(S * (.26 + .16 * (i ? twist : -twist)), back ? -.10 + .2 * i * Math.abs(twist) : .10, back ? -.055 : .10).add(r.a); if (back) t2.z = r.a.z - .035; else t2.z = r.a.z + .095; T.lerp(t2, sstep(.15, .85, dead)); P.lerp(t3.set(S * .8, -.7, back ? .05 : -.4), buck); curl = lerp(curl, .5, fall); }
      const E = ik2(b('ua' + n), b('fa' + n), r, r.a, T, P.normalize()); const H = b('ha' + n); H.position.copy(E); H.quaternion.copy(b('fa' + n).quaternion); if (bike && root.parent?.userData.barQ && !(W && aim > .3 && i)) { t3.set(0, -.12, 1).normalize().applyQuaternion(root.parent.userData.barQ); t4.set(-S, 0, 0).applyQuaternion(root.parent.userData.barQ); q1.setFromRotationMatrix(M.inv); limb(H, O0, HD[i], Z, O0, t3.applyQuaternion(q1), t4.applyQuaternion(q1)); H.position.copy(E); }
      if (W && !s.dead && (i || rifle) && !seat) { const g = held[W].userData.grips[i]; if (g.d) { q1.setFromRotationMatrix(M.inv).multiply(hold.quaternion); q2.copy(H.quaternion); limb(H, O0, HD[i], Z, O0, t3.copy(g.d).applyQuaternion(q1), t4.copy(g.t).applyQuaternion(q1)); H.position.copy(E); q1.copy(H.quaternion); H.quaternion.copy(q2).slerp(q1, wepW); } }
      e1.set(0, 0, -S * curl); b('fi' + n).quaternion.setFromEuler(e1);
    }
    if (W) { muzzle.position.copy(held[W].userData.muzzle).applyMatrix4(hold.matrix).multiplyScalar(sc); muzzle.quaternion.copy(hold.quaternion); if (held[W].userData.tick) held[W].userData.tick(t, dt); } else { muzzle.position.set(-.1, 1.35 * sc, .5); muzzle.quaternion.identity(); }
    if (dt > 0) first = false;
  }
  const api = { root, muzzle, height: 1.76 * sc, triangles: { near: G.near.index.count / 3, far: G.far.index.count / 3 }, bones: b, outfit: o,
    set(n) { Object.assign(s, n); if (n.fire) { rec = 1; s.fire = false; } }, update(dt) { pose(Math.min(dt, .1)); }, dispose() { skel.dispose(); mat.dispose(); root.removeFromParent(); } };
  pose(0); return api;
}
