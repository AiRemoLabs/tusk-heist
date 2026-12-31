// Instanced crops with wind, and a trample map that flattens them. Also used for homestead banana clumps.
import * as THREE from 'three';
import { rng } from '../../core/layout.js';
import { scrub, PLOTS, buildDist, streetDist } from './yards.js';
import { FARM, village, town, toWorld, roadDist, townDist, TOWN } from './plan.js';
const SPAN = 184, RES = 256;
// thin leaves: a little shadowed light passes through when seen against the sun
const LIGHT = `#include <lights_physical_pars_fragment>
vec3 gLeaf=vec3(0.);
void RE_Direct_Crop(const in IncidentLight l,const in vec3 gp,const in vec3 n,const in vec3 v,const in vec3 cn,const in PhysicalMaterial material,inout ReflectedLight r){ RE_Direct_Physical(l,gp,n,v,cn,material,r); float back=saturate(.3-.6*dot(n,l.direction)),fw=saturate(-dot(v,l.direction)); r.directDiffuse+=l.color*gLeaf*(back*(.35+.6*fw*fw*fw)*RECIPROCAL_PI); }
#undef RE_Direct
#define RE_Direct RE_Direct_Crop`;

function geo() {
  const P = [], N = [], C = [], I = [], E = [];
  return { v(x, y, z, nx, ny, nz, c, k = 1, e0 = 0, e1 = -1) { E.push(e0, e1); P.push(x, y, z); N.push(nx, ny, nz); C.push(c[0] * k, c[1] * k, c[2] * k); return P.length / 3 - 1; }, t(...a) { I.push(...a); },
    done() { const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); o.setAttribute('leaf', new THREE.Float32BufferAttribute(E, 2)); o.setIndex(I); return o; } };
}
function paddyGeo() {
  const g = geo(), R = rng(3);
  for (let i = 0; i < 9; i++) {
    const a = R() * 6.283, l = .5 + R() * .32, b = .10 + R() * .2, dx = Math.cos(a), dz = Math.sin(a), w = .0085, ox = (R() - .5) * .09, oz = (R() - .5) * .09, k = .8 + R() * .4, gold = R() < .22, c0 = [.055, .10, .02], c1 = gold ? [.30, .25, .07] : [.13, .24, .045];
    const q = (t, m) => { const s = b * t * t; return [ox + dx * s - dz * w * m, l * t * (1 - .18 * t * t), oz + dz * s + dx * w * m]; }, n = [dx * .35, .9, dz * .35];
    const A = g.v(...q(0, 1), ...n, c0, k * .5), B = g.v(...q(0, -1), ...n, c0, k * .5), D = g.v(...q(.55, 1), ...n, c1, k * .8), E = g.v(...q(.55, -1), ...n, c1, k * .8), F = g.v(...q(1, 0), ...n, c1, k * 1.15); g.t(A, B, E, A, E, D, D, E, F);
  } return g.done();
}
function bananaGeo(seed, low = false) {
  const g = geo(), R = rng(seed), Q = rng(seed + 50), ms = low ? [-1, 0, 1] : [-1, -.5, 0, .5, 1], H = 2.3 + R() * .5, st = (y, r, k) => { const o = []; for (let i = 0; i <= 7; i++) { const a = i / 7 * 6.283; o.push(g.v(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a), .1, Math.sin(a), i % 2 ? [.16, .19, .06] : [.20, .13, .07], k)); } return o; };
  const rings = [st(0, .15, .6), st(H * .5, .12, .9), st(H, .07, 1)]; for (let j = 0; j < 2; j++) for (let i = 0; i < 7; i++) g.t(rings[j][i], rings[j + 1][i], rings[j + 1][i + 1], rings[j][i], rings[j + 1][i + 1], rings[j][i + 1]);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + R() * .4, L = 1.7 + R() * .6, W = .29 + R() * .05, dead = i > 7, dx = Math.cos(a), dz = Math.sin(a), seg = low ? 4 : 8; let x = 0, y = H - .05, e = 1.25 - i * .13; const row = [];
    for (let s = 0; s <= seg; s++) {
      const t = s / seg, w = t < .13 ? .02 : (dead ? .42 : 1) * W * Math.max(.02, Math.sin(Math.PI * ((t - .06) / .94) ** .8)) ** .55, tear = (Q() - .5) * .10 * t, sh = .75 + t * .35, c = dead ? [.20, .125, .06] : [.055 * sh, .13 * sh, .022 * sh], nx = -Math.sin(e), ny = Math.cos(e);
      const at = m => [dx * x - dz * w * m, y + w * .30 * Math.abs(m) - w * .22 * m * m + tear * m, dz * x + dx * w * m], nn = m => [dx * nx + dz * .3 * m, ny, dz * nx - dx * .3 * m], ed = dead ? [.15, .09, .04] : c;
      row.push(ms.map(m => g.v(...at(m), ...nn(m), Math.abs(m) === 1 ? ed : c, Math.abs(m) === 1 ? .9 : 1, m, t * L + i * 3))); x += Math.cos(e) * L / seg; y += Math.sin(e) * L / seg; e -= (.30 + i * .022) * (.5 + t) * 8 / seg;
    }
    for (let s = 0; s < seg; s++) for (let m = 0; m < ms.length - 1; m++) g.t(row[s][m], row[s][m + 1], row[s + 1][m + 1], row[s][m], row[s + 1][m + 1], row[s + 1][m]);
  }
  if (!low) for (let k = 0; k < 5; k++) for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283, ca = Math.cos(a), sa = Math.sin(a), y = H - .45 - k * .1, r = .13 - k * .008, x = .34 + ca * r, z = sa * r, c = [.17, .25, .05]; g.t(g.v(x, y, z, ca, .2, sa, c, .7), g.v(x + ca * .02 - sa * .03, y + .15, z + sa * .02 + ca * .03, ca, .2, sa, c, 1.1), g.v(x + ca * .02 + sa * .03, y + .15, z + sa * .02 - ca * .03, ca, .2, sa, c)); }
  return g.done();
}
function tapiocaGeo(seed) {
  const g = geo(), R = rng(seed);
  for (let s = 0; s < 3; s++) {
    const a = s * 2.1 + R(), H = 1.25 + R() * .6, lx = Math.cos(a) * .28, lz = Math.sin(a) * .28, c = [.17, .11, .07], tri = [[1, 0], [-.6, .87], [-.6, -.87]];
    const A = tri.map(p => g.v(p[0] * .016, 0, p[1] * .016, p[0], 0, p[1], c, .7)), B = tri.map(p => g.v(lx + p[0] * .01, H, lz + p[1] * .01, p[0], 0, p[1], c)); for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; g.t(A[i], B[i], B[j], A[i], B[j], A[j]); }
    for (let i = 0; i < 9; i++) {
      const t = .5 + i / 9 * .52, la = i * 2.4 + s, r = .22 + R() * .16, y = H * t + .05 + R() * .06, x = lx * t + Math.cos(la) * r, z = lz * t + Math.sin(la) * r, k = .7 + R() * .5;
      for (let f = 0; f < 6; f++) { const fa = la + (f - 2.5) * .62, l = .187 - Math.abs(f - 2.5) * .022, w = .024, fx = Math.cos(fa), fz = Math.sin(fa), n = [fx * .3, .95, fz * .3], cc = [.06, .15, .03]; const p = g.v(x, y, z, ...n, cc, k * .8), q = g.v(x + fx * l * .55 - fz * w, y - .012, z + fz * l * .55 + fx * w, ...n, cc, k), u = g.v(x + fx * l * .55 + fz * w, y - .012, z + fz * l * .55 - fx * w, ...n, cc, k * .9), e = g.v(x + fx * l, y - .06, z + fz * l, ...n, cc, k * 1.1); g.t(p, q, e, p, e, u); }
    }
  } return g.done();
}

// leafy bush: small leaves over a rounded, uneven crown
function shrubGeo(seed, low = false) {
  const g = geo(), R = rng(seed), n = low ? 26 : 84; for (let i = 0; i < n; i++) { const a = i * 2.4 + R() * 1.6, t = Math.min(1, (i + .5) / n + (R() - .5) * .22), lump = .75 + .25 * Math.sin(a * 2 + seed), y = .06 + t * .95, r = Math.sqrt(Math.max(.02, 1 - (t * 1.02 - .3) ** 2 * 1.6)) * .55 * lump * (.7 + R() * .4), x = Math.cos(a) * r, z = Math.sin(a) * r, l = (low ? .46 : .25) * (.75 + R() * .6), w = l * .32, k = (.45 + t * .75) * (.8 + R() * .4), c = R() < .12 ? [.17, .17, .05] : [.055, .115, .028], fx = Math.cos(a + (R() - .5)), fz = Math.sin(a + (R() - .5)), up = -.35 + R() * 1.3, n0 = [x * .9, .35 + t * .6, z * .9]; const p = g.v(x, y, z, ...n0, c, k * .7), q = g.v(x + fx * l * .5 - fz * w, y + l * up * .6, z + fz * l * .5 + fx * w, ...n0, c, k), u = g.v(x + fx * l * .5 + fz * w, y + l * up * .6, z + fz * l * .5 - fx * w, ...n0, c, k * .9), e = g.v(x + fx * l, y + l * up * .7, z + fz * l, ...n0, c, k * 1.15); g.t(p, q, e, p, e, u); } return g.done();
}
// coconut palm, trunk leaning towards +x
function palmGeo(seed) {
  const g = geo(), R = rng(seed), H = 10, lean = y => .9 * (y / H) ** 1.7, rings = []; for (let j = 0; j <= 8; j++) { const y = H * j / 8, r = .15 - .055 * j / 8 + (j ? 0 : .07), o = []; for (let i = 0; i <= 7; i++) { const a = i / 7 * 6.283; o.push(g.v(lean(y) + Math.cos(a) * r, y - (j ? 0 : .3), Math.sin(a) * r, Math.cos(a), 0, Math.sin(a), j % 2 ? [.23, .19, .15] : [.17, .14, .11])); } rings.push(o); }
  for (let j = 0; j < 8; j++) for (let i = 0; i < 7; i++) g.t(rings[j][i], rings[j + 1][i], rings[j + 1][i + 1], rings[j][i], rings[j + 1][i + 1], rings[j][i + 1]);
  for (let f = 0; f < 17; f++) { const a = f * 2.4, dx = Math.cos(a), dz = Math.sin(a), old = f > 14, L = 3.3 + R() * .7; let e = 1.2 - f * .115, x = 0, y = 0, px = 0, py = 0; const c = old ? [.22, .14, .06] : [.07 + f * .003, .135, .028], N = 13;
    for (let s = 1; s <= N; s++) { x += Math.cos(e) * L / N; y += Math.sin(e) * L / N; const t = s / N, W = (.25 + .75 * Math.sin(Math.PI * Math.min(1, t * .9 + .08))) * .78, P = (r, m, d) => [lean(H) + dx * r - dz * m, H + d, dz * r + dx * m]; for (const m of [-1, 1]) { const n = [dx * .2 - dz * m * .4, .85, dz * .2 + dx * m * .4]; g.t(g.v(...P(px, m * .015, py), ...n, c, .75), g.v(...P(x, m * .015, y), ...n, c, .85), g.v(...P(x + W * .45, m * W * .8, y - W * (.38 + t * .3)), ...n, c, 1.15)); } px = x; py = y; e -= (.10 + f * .007) * (1 + t); } }
  for (let i = 0; i < 6; i++) { const a = i * 1.05, x = lean(H) + Math.cos(a) * .24, z = Math.sin(a) * .24, y = H - .3, c = [.16, .17, .04], T = [0, -.15, 0], U = [0, .15, 0], q = [0, 1, 2, 3].map(k => { const b = k * 1.571; return g.v(x + Math.cos(b) * .12, y, z + Math.sin(b) * .12, Math.cos(b), 0, Math.sin(b), c); }), t = g.v(x, y + .15, z, 0, 1, 0, c), d = g.v(x, y - .15, z, 0, -1, 0, c, .5); for (let k = 0; k < 4; k++) g.t(q[k], t, q[(k + 1) % 4], q[(k + 1) % 4], d, q[k]); }
  return g.done();
}

export function buildCrops(X) {
  const { ctx, H, object, updates } = X, R = rng(808), T = new Uint8Array(RES * RES * 4); for (let i = 0; i < RES * RES; i++) T.set([0, 128, 128, 255], i * 4);
  const tex = new THREE.DataTexture(T, RES, RES); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const wind = ctx.wind || { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, strength: { value: .5 } }, U = { uTr: { value: tex }, uTc: { value: new THREE.Vector3(FARM.x, FARM.z, SPAN) }, wT: wind.time, wD: wind.dir, wS: wind.strength };
  const patchV = (s, flex, grow) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      uniform sampler2D uTr; uniform vec3 uTc; uniform float wT,wS; uniform vec2 wD; vec3 cropP; attribute vec2 leaf; varying vec2 vLf;`).replace('#include <begin_vertex>', `vec3 transformed=position; vLf=leaf; { vec3 o=instanceMatrix[3].xyz; float ds=distance(cameraPosition,o); transformed.xz*=1.+${grow}*clamp((ds-12.)/40.,0.,2.5); vec3 p=(instanceMatrix*vec4(transformed,1.)).xyz-o; vec4 tr=texture2D(uTr,(o.xz-uTc.xy)/uTc.z+.5); float k=smoothstep(.1,.9,tr.r);
      float g=sin(wT*1.7+dot(o.xz,wD)*.22)*.5+sin(wT*3.9+o.x*.7+o.z*.9)*.22+.45; float b=p.y*p.y*${flex}*(wS*g+.04*sin(wT*7.+o.x*3.+p.x*9.)); p.xz+=wD*b*(1.-k); p.y-=b*b*.4;
      vec2 d=normalize(tr.gb*2.-1.+vec2(.02,.013)); float y=p.y; p.y=mix(y,.05+y*.06+.05*fract(o.x*7.3),k); p.xz+=d*y*.85*k; cropP=o+p; }`)
    .replace('#include <project_vertex>', 'vec4 mvPosition=viewMatrix*vec4(cropP,1.); gl_Position=projectionMatrix*mvPosition;').replace('#include <worldpos_vertex>', 'vec4 worldPosition=vec4(cropP,1.);'); };
  const mat = (flex, grow, key) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, side: THREE.DoubleSide });
    m.onBeforeCompile = s => { patchV(s, flex, grow); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLf;').replace('#include <lights_physical_pars_fragment>', LIGHT)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float vein=0.; if(vLf.y>=0.){ float am=abs(vLf.x),q=vLf.y*13.+sign(vLf.x)*3.+am*.9,c=floor(q),h=fract(sin(c*12.99+sign(vLf.x)*4.1)*43758.5); if(h>.45&&am>.25+h*.5&&fract(q)<.10*am) discard; vein=sin((vLf.y*1.+am*.05)*210.); diffuseColor.rgb*=.93+.09*vein; float mid=smoothstep(.07,.02,am); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.17,.055),mid*.8); diffuseColor.rgb*=.85+.3*fract(sin(floor(vLf.y/3.)*7.7)*91.); }`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n if(!gl_FrontFacing) normal=-normal; normal=normalize(normal+vec3(0.,.12+.10*vein,0.)); gLeaf=diffuseColor.rgb*vec3(1.25,1.15,.45);'); };
    m.customProgramCacheKey = () => 'crop' + key; const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); d.onBeforeCompile = s => patchV(s, flex, grow); d.customProgramCacheKey = () => 'cropd' + key; return [m, d];
  };
  // lod: full detail to a metres, thinned to `min` by b metres
  const kinds = { paddy: { g: [paddyGeo()], m: mat('.16', '1.7', 'p'), far: 230, a: 5, b: 44, min: .05, shadow: false }, banana: { g: [bananaGeo(4), bananaGeo(9)], low: [bananaGeo(4, true), bananaGeo(9, true)], m: mat('.018', '0.', 'b'), far: 420, a: 55, b: 260, min: .5, shadow: true }, tapioca: { g: [tapiocaGeo(5), tapiocaGeo(8)], m: mat('.035', '.35', 't'), far: 260, a: 8, b: 75, min: .2, shadow: true }, shrub: { g: [shrubGeo(3), shrubGeo(6)], low: [shrubGeo(3, true), shrubGeo(6, true)], m: mat('.02', '0.', 's'), far: 330, a: 35, b: 240, min: .35, shadow: true }, palm: { g: [palmGeo(2), palmGeo(7)], m: mat('.0012', '0.', 'c'), far: 800, a: 800, b: 900, min: 1, shadow: true } }; kinds.greens = { ...kinds.shrub, far: 170, a: 12, b: 110, min: .3 };
  const cells = (kind, pts, s = 42) => { const m = new Map(); for (const p of pts) { const k = Math.floor(p.x / s) + ',' + Math.floor(p.z / s); m.has(k) ? m.get(k).push(p) : m.set(k, [p]); } for (const l of m.values()) field(kind, l); };   // small groups, so detail falls off locally
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), S = new THREE.Vector3(), Pp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), meshes = [], C = new THREE.Color();
  const field = (kind, pts) => {
    if (!pts.length) return; for (let i = pts.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [pts[i], pts[j]] = [pts[j], pts[i]]; }
    const K = kinds[kind]; K.g.forEach((g, gi) => {
      const l = pts.filter((_, i) => i % K.g.length === gi); if (!l.length) return; const m = new THREE.InstancedMesh(g, K.m[0], l.length); m.customDepthMaterial = K.m[1];
      l.forEach((p, i) => { q.setFromAxisAngle(up, p.r ?? R() * 6.283); S.setScalar(p.s ?? .85 + R() * .3); M.compose(Pp.set(p.x, p.y, p.z), q, S); m.setMatrixAt(i, M); const k = .78 + R() * .45; m.setColorAt(i, C.setRGB(k * (.95 + R() * .15), k, k * .9)); });
      m.computeBoundingSphere(); m.castShadow = K.shadow; m.receiveShadow = true; if (!K.shadow) m.layers.set(1); m.matrixAutoUpdate = false; object.add(m); meshes.push({ m, K, hi: g, lo: K.low?.[gi], n: l.length, c: m.boundingSphere.center.clone(), r: m.boundingSphere.radius });
    });
  };
  for (const p of FARM.plots) {
    const wet = p.kind === 'paddy', sp = { paddy: .3, banana: 2.5, tapioca: 1.35 }[p.kind], nx = wet ? 3 : 1, nz = wet ? 2 : 1, hx = p.hx - .9, hz = p.hz - .9, tiles = Array.from({ length: nx * nz }, () => []);
    for (let z = -hz; z <= hz; z += sp) for (let x = -hx; x <= hx; x += sp) { const jx = x + (R() - .5) * sp * .35, jz = z + (R() - .5) * sp * .35, w = toWorld(p, jx, jz); if (!wet && R() < .06) continue; const t = Math.min(nx - 1, Math.floor((x + hx) / (2 * hx) * nx)) + nx * Math.min(nz - 1, Math.floor((z + hz) / (2 * hz) * nz)); tiles[t].push({ x: w.x, z: w.z, y: wet ? p.y : H(w.x, w.z) - .04 }); }
    for (const t of tiles) field(p.kind, t);
  }
  // homestead bananas behind the houses and in the town's back yards
  const home = []; for (const h of village.filter(i => i.type === 'house')) for (let k = 0; k < 7; k++) { const w = toWorld(h, (R() - .5) * h.hx * 2.6, -h.hz - 2 - R() * 5); if (roadDist(w.x, w.z) > 2 && !village.some(i => Math.hypot(i.x - w.x, i.z - w.z) < Math.hypot(i.hx, i.hz) * .85 + 1)) home.push({ x: w.x, z: w.z, y: H(w.x, w.z) - .04, s: .8 + R() * .45 }); } cells('banana', home);
  const yard = [], inside = (o, x, z, m) => { const dx = x - o.x, dz = z - o.z, c = Math.cos(o.rot), s = Math.sin(o.rot); return Math.abs(dx * c - dz * s) < o.hx + m && Math.abs(dx * s + dz * c) < o.hz + m; };
  for (let t = 0; t < 700 && yard.length < 110; t++) { const x = 540 + R() * 160, z = 566 + R() * 108; if (roadDist(x, z) < 5 || townDist(x, z) < 4 || TOWN.streetsX.some(s => Math.abs(s - x) < 9) || TOWN.streetsZ.some(s => Math.abs(s - z) < 9) || town.some(o => inside(o, x, z, 2.6))) continue; for (let k = 0; k < 3; k++) { const px = x + (R() - .5) * 2.5, pz = z + (R() - .5) * 2.5; yard.push({ x: px, z: pz, y: H(px, pz) - .04, s: .8 + R() * .5 }); } } cells('banana', yard);
  // town scrub, kitchen plots, and palms set against back walls where nobody can walk through the trunk
  const Rt = rng(515), quarter = [[], [], [], [], [], []]; for (let t = 0; t < 5200; t++) { const x = 492 + Rt() * 254, z = 526 + Rt() * 190, a = scrub(x, z); if (a < .55 || Rt() > a * a * .5 || streetDist(x, z) < 2.2 || buildDist(x, z) < 1.6) continue; const n = 1 + Math.floor(Rt() * 3); for (let k = 0; k < n; k++) { const px = x + (Rt() - .5) * 1.6 * k, pz = z + (Rt() - .5) * 1.6 * k; if (scrub(px, pz) < .4) continue; quarter[(x < 577 ? 0 : x < 662 ? 1 : 2) + (z < 620 ? 0 : 3)].push({ x: px, z: pz, y: H(px, pz) - .06, s: .45 + Rt() * Rt() * 1.15 }); } } for (const l of quarter) field('shrub', l);
  PLOTS.forEach(([cx, cz, hx, hz], i) => { const l = [], tap = i % 3 === 1; for (let z = cz - hz + .9; z < cz + hz - .4; z += tap ? 1.35 : .9) for (let x = cx - hx + .8; x < cx + hx - .5; x += tap ? 1.3 : .75) if (Rt() > .08) l.push({ x: x + (Rt() - .5) * .2, z: z + (Rt() - .5) * .12, y: H(x, z) + .02, s: tap ? .7 + Rt() * .3 : .3 + Rt() * .16 }); field(tap ? 'tapioca' : 'greens', l); });
  const palms = []; for (const o of town) { if (o.type !== 'shop' || o.floors > 2) continue; for (const [lx, k] of [[-.75, 0], [.8, 1]]) { if ((o.id * 7 + k * 3) % 5 > 2) continue; const p = toWorld(o, lx * o.hx, -o.hz - .2), f = toWorld(o, lx * o.hx, -o.hz - 3); if (buildDist(f.x, f.z) < 2 || streetDist(f.x, f.z) < 1) continue; const dx = f.x - p.x, dz = f.z - p.z; palms.push({ ...p, y: H(p.x, p.z), s: .92 + Rt() * .3, r: Math.atan2(-dz, dx) + (Rt() - .5) * .7 }); } } field('palm', palms);

  let dirty = false, flat = 0; const cell = SPAN / RES, area = FARM.plots.reduce((a, p) => a + p.hx * p.hz * 4, 0), mask = new Uint8Array(RES * RES);
  updates.push((dt, cam) => { for (const e of meshes) { const d = Math.max(0, e.c.distanceTo(cam) - e.r); e.m.visible = d < e.K.far; if (!e.m.visible) continue; if (e.lo) e.m.geometry = d > 9 ? e.lo : e.hi; const k = 1 - Math.min(1, Math.max(0, (d - e.K.a) / (e.K.b - e.K.a))); e.m.count = Math.max(1, Math.round(e.n * Math.max(e.K.min, k * k))); } if (dirty) { tex.needsUpdate = true; dirty = false; } });
  for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) mask[j * RES + i] = FARM.plots.some(p => inside(p, FARM.x + ((i + .5) / RES - .5) * SPAN, FARM.z + ((j + .5) / RES - .5) * SPAN, 0)) ? 1 : 0;
  // flattens crops round (x,z); optional heading (dx,dz) sets the lie. returns newly flattened area in square metres
  X.trample = (x, z, r = 1, dx = 0, dz = 0) => {
    const u = ((x - FARM.x) / SPAN + .5) * RES, v = ((z - FARM.z) / SPAN + .5) * RES, rr = r / cell; if (u < -rr || v < -rr || u > RES + rr || v > RES + rr) return 0; let n = 0;
    for (let j = Math.max(1, Math.floor(v - rr - 1)); j <= Math.min(RES - 2, v + rr + 1); j++) for (let i = Math.max(1, Math.floor(u - rr - 1)); i <= Math.min(RES - 2, u + rr + 1); i++) {
      const ex = i + .5 - u, ez = j + .5 - v, d = Math.hypot(ex, ez) || 1, a = Math.min(255, Math.max(0, (rr + .6 - d) * 255)) | 0, o = (j * RES + i) * 4; if (a <= T[o]) continue;
      if (mask[j * RES + i]) n += (a - T[o]) / 255; T[o] = a; const gx = ex / d * .5 + dx * 1.2, gz = ez / d * .5 + dz * 1.2, l = Math.hypot(gx, gz) || 1; T[o + 1] = 128 + gx / l * 120; T[o + 2] = 128 + gz / l * 120; dirty = true;
    } flat += n * cell * cell; return n * cell * cell;
  };
  X.cropsFlattened = () => Math.min(1, flat / area);
  // the herd's last visit: a swath through two plots
  for (let i = 0; i < 40; i++) { const t = i / 40, p = toWorld(FARM, 74 - t * 62, -30 + t * 26 + Math.sin(t * 7) * 3); X.trample(p.x, p.z, 1.5 + Math.sin(i) * .4, -.8, .4); } flat = 0;
}
