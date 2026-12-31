// Leaf atlas and bark textures, modelled in 3D and rendered once on the GPU.
// Colour and normal targets are coverage-premultiplied (cleared to 0), so mip levels stay halo free: divide by alpha.
import * as THREE from 'three';
import { GLSL_NOISE, mulberry, lerp } from './shared.js';

const D = 512 / 2048, H = D / 2;
// uv rects [x, y, w, h] in the atlas. Sprigs grow up from the bottom centre; strips run along +u with the rib at mid v.
export const CELLS = {
  broadA: [0, 0, D, D], broadB: [D, 0, D, D], teak: [2 * D, 0, D, D], mango: [3 * D, 0, D, D],
  bamboo: [0, D, D, D], shola: [D, D, D, D], lantana: [2 * D, D, D, D], herb: [3 * D, D, D, D],
  coconut: [0, 2 * D, 2 * D, D], areca: [2 * D, 2 * D, 2 * D, H], banana: [2 * D, 2 * D + H, 2 * D, H],
  fern: [0, 3 * D, 2 * D, H], vine: [0, 3 * D + H, 2 * D, H], grass: [2 * D, 3 * D, D, D], egrass: [3 * D, 3 * D, D, D],
};

const PROFILE = {
  ellipse: t => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.85)), 0.75) * (t > 0.86 ? lerp(1, 0.55, (t - 0.86) / 0.14) : 1),
  obovate: t => Math.pow(Math.sin(Math.PI * Math.pow(t, 1.25)), 0.7),
  lance: t => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.6)), 1.0),
  heart: t => t < 0.18 ? 0.55 + 0.45 * Math.sqrt(t / 0.18) : Math.pow(1 - (t - 0.18) / 0.82, 0.62),
  blade: t => Math.min(1, t * 8 + 0.35) * Math.pow(1 - t, 0.55),
  strip: t => Math.min(1, t * 10 + 0.4) * Math.pow(1 - t, 0.4),
};
const V = (x, y, z) => new THREE.Vector3(x, y, z);

class Sheet {
  constructor(seed) { this.p = []; this.n = []; this.uv = []; this.c = []; this.k = []; this.i = []; this.r = mulberry(seed); }
  vert(p, n, u, v, c, kind) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(u, v); this.c.push(c[0], c[1], c[2]); this.k.push(kind, this.rnd); return this.p.length / 3 - 1; }
  // One leaf: curved, cupped blade. a = base, d = direction, n = face normal, droop bends it along -n and -y.
  leaf(a, d, n, len, w, { profile = 'ellipse', droop = 0.25, cup = 0.28, seg = 7, kind = 0, col = [0.1, 0.2, 0.04], side = 0, wave = 0 } = {}) {
    this.rnd = this.r(); const f = PROFILE[profile]; d = d.clone().normalize();
    const s0 = V(0, 0, 0).crossVectors(d, n).normalize(); let nn = V(0, 0, 0).crossVectors(s0, d).normalize();
    const p = a.clone(), dir = d.clone(), ph = this.rnd * 6.28; let prev = null;
    for (let k = 0; k <= seg; k++) {
      const t = k / seg, hw = (Math.max(0, f(t)) || 0) * w * 0.5;
      nn = V(0, 0, 0).crossVectors(s0, dir).normalize();
      const L = [], wob = wave * Math.sin(t * 17 + ph) * hw;
      for (const s of [-1, 1]) {
        const e = p.clone().addScaledVector(s0, s * hw).addScaledVector(nn, hw * cup + wob * s);
        const ne = nn.clone().addScaledVector(s0, -s * (cup + 0.18)).normalize(), nm = nn.clone().addScaledVector(s0, -s * cup * 0.7).normalize();
        L.push(this.vert(p, nm, t, 0, col, kind), this.vert(e, ne, t, s, col, kind));
      }
      if (prev) for (const o of [0, 2]) { const [a0, b0, a1, b1] = [prev[o], prev[o + 1], L[o], L[o + 1]]; this.i.push(a0, b0, a1, b0, b1, a1); }
      prev = L; p.addScaledVector(dir, len / seg); dir.addScaledVector(nn, -droop / seg).normalize(); if (side) dir.addScaledVector(s0, side / seg).normalize();
    }
  }
  stem(a, b, r0, r1, col, z = 0.002) {
    this.rnd = this.r(); const d = b.clone().sub(a), s = V(-d.y, d.x, 0).normalize(), q = [];
    for (const [p, r, t] of [[a, r0, 0], [b, r1, 1]]) for (const e of [-1, 0, 1]) q.push(this.vert(p.clone().addScaledVector(s, e * r).add(V(0, 0, e ? 0 : r + z)), V(s.x * e, s.y * e, e ? 0.35 : 1).normalize(), t, e, col, 1));
    for (const o of [0, 1]) this.i.push(q[o], q[o + 1], q[o + 3], q[o + 1], q[o + 4], q[o + 3]);
  }
  tint(base, amt = 0.25) { const k = 1 + (this.r() - 0.5) * 2 * amt, y = (this.r() - 0.4) * amt; return [base[0] * (k + y), base[1] * k, base[2] * (k - y * 0.5)]; }
  geometry() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('col', f(this.c, 3)); g.setAttribute('kind', f(this.k, 2)); g.setIndex(this.i);
    return g;
  }
}

// Branching sprig filling x -0.5..0.5, y 0..1
function sprig(seed, o) {
  const s = new Sheet(seed), r = s.r, stemCol = o.stem || [0.09, 0.065, 0.035];
  const twig = (a, dir, len, depth) => {
    const n = Math.max(3, Math.round(len / o.step)); let p = a.clone(), d = dir.clone();
    for (let k = 0; k < n; k++) {
      const q = p.clone().addScaledVector(d, len / n); s.stem(p, q, o.twig * (1.2 - k / n) * (depth ? 0.6 : 1), o.twig * (1.1 - (k + 1) / n) * (depth ? 0.6 : 1), stemCol);
      p = q; d.applyAxisAngle(V(0, 0, 1), (r() - 0.5) * 0.25);
      const t = (k + 1) / n;
      if (depth < (o.depth || 1) && o.side && t > 0.12 && t < 0.85 && k % (depth ? 3 : o.side) === 0) for (const sg of [-1, 1]) if (r() < 0.85) twig(p.clone().add(V(0, 0, (r() - 0.5) * 0.08)), d.clone().applyAxisAngle(V(0, 0, 1), sg * lerp(1.15, 0.6, t) * (0.8 + r() * 0.35)).normalize(), len * lerp(0.54, 0.26, t) * (0.8 + r() * 0.4), depth + 1);
      if (t < o.bare && !depth) continue; if (depth < (o.depth || 1) && o.depth > 1 && t < 0.7) continue;
      for (let m = 0; m < o.per; m++) { if (r() < (o.gap ?? 0.3)) continue;
        const sg = o.per === 1 ? (k % 2 ? 1 : -1) : m % 2 ? 1 : -1, last = k === n - 1;
        const ang = sg * o.angle * (last ? 0.5 * r() : 1) * (0.7 + r() * 0.6), ld = d.clone().applyAxisAngle(V(0, 0, 1), ang); ld.z = (r() - 0.35) * 0.8;
        const nn = V((r() - 0.5) * 0.9, (r() - 0.5) * 0.9 + 0.15, 1).normalize(), L = o.len * (0.7 + r() * 0.5) * (last ? 0.9 : 1);
        const young = last && r() < (o.young || 0.3);
        s.leaf(p.clone().add(V(0, 0, r() * 0.06)), ld, nn, L, L * o.w * (0.85 + r() * 0.3), { profile: o.profile, droop: o.droop * (0.4 + r()), cup: 0.15 + r() * 0.3, col: s.tint(young ? o.youngCol || [0.2, 0.3, 0.05] : r() < 0.012 ? [0.26, 0.17, 0.04] : o.col, o.vary || 0.28), side: (r() - 0.5) * 0.7, wave: o.wave || 0.05 });
      }
    }
  };
  twig(V(0, 0.0, 0), V((r() - 0.5) * 0.1, 1, 0).normalize(), o.height || 0.82, 0);
  if (o.extra) o.extra(s); return s;
}
// Feather frond along +x, x 0..1, y -h..h
function frond(seed, o) {
  const s = new Sheet(seed), r = s.r; let p = V(0.005, 0, 0);
  const n = o.n; for (let k = 0; k < 24; k++) { const q = V((k + 1) / 24 * 0.97, 0, 0.012); s.stem(p, q, lerp(o.rib, o.rib * 0.2, k / 24), lerp(o.rib, o.rib * 0.2, (k + 1) / 24), o.stem || [0.2, 0.2, 0.06], 0.012); p = q; }
  for (let k = 0; k < n; k++) for (const sg of [-1, 1]) {
    const t = lerp(o.from, 0.985, k / n) + r() * 0.004, L = o.h * o.shape(t) * (0.9 + r() * 0.16), a = lerp(o.a0, o.a1, t) * (0.93 + r() * 0.14);
    if (r() < (o.gap || 0)) continue;
    s.leaf(V(t * 0.97, 0, r() * 0.02), V(Math.cos(a), sg * Math.sin(a), 0.08), V((r() - 0.5) * 0.5, sg * -0.45 + (r() - 0.5) * 0.3, 1).normalize(), L, o.w * (0.85 + 0.3 * r()), { profile: o.profile || 'strip', droop: (o.droop || 0.3) * r(), cup: 0.35, seg: 5, side: sg * -(o.bend || 0.3), col: s.tint(r() < 0.04 ? [0.26, 0.2, 0.06] : o.col, o.vary || 0.2), kind: 2 });
  }
  return s;
}
function bananaLeaf(seed) {
  const s = new Sheet(seed), r = s.r; const n = 34; s.rnd = 0.5;
  for (const sg of [-1, 1]) { let t = 0.03; while (t < 0.985) { const w = (0.02 + r() * 0.07) * (r() < 0.3 ? 0.5 : 1), t1 = Math.min(0.99, t + w); s.rnd = r(); const c = s.tint([0.12, 0.24, 0.035], 0.18), nx = (r() - 0.5) * 0.5, q = [], shear = 0.03 + r() * 0.03;
    const prof = u => 0.108 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.pow(u, 0.7) * 0.93 + 0.06))), 0.55);
    for (const u of [t, t1 - 0.0022]) for (const v of [0, 0.5, 1]) q.push(s.vert(V(u + shear * v, sg * prof(u) * v * (0.96 + r() * 0.05), 0.001), V(nx, -sg * (0.25 + 0.3 * v), 1).normalize(), u, v * sg, c, 3));
    for (const o of [0, 1]) s.i.push(q[o], q[o + 1], q[o + 3], q[o + 1], q[o + 4], q[o + 3]); t = t1; } }
  s.stem(V(0, 0, 0.004), V(0.97, 0, 0.004), 0.007, 0.0015, [0.28, 0.34, 0.1], 0.004); return s;
}
function blades(seed, o) {
  const s = new Sheet(seed), r = s.r;
  for (let k = 0; k < o.n; k++) { const x = (r() + r() + r() - 1.5) * o.spread, L = o.h * (0.45 + 0.55 * r()), a = x * o.fan + (r() - 0.5) * 0.35;
    s.leaf(V(x, 0, r() * 0.1), V(Math.sin(a), Math.cos(a), (r() - 0.5) * 0.2), V((r() - 0.5) * 1.2, 0, 1), L, o.w * (0.6 + 0.7 * r()), { profile: 'blade', droop: (r() - 0.5) * 0.8, side: (r() - 0.5) * o.bend + a * 0.9, seg: 9, cup: 0.4, kind: 4, col: s.tint(r() < o.dry ? [0.32, 0.25, 0.1] : o.col, 0.25) }); }
  if (o.extra) o.extra(s); return s;
}

const bakeVert = /* glsl */`
in vec3 position, normal, col; in vec2 uv, kind; uniform mat4 projectionMatrix, modelViewMatrix; out vec3 vN, vC, vP; out vec2 vUv, vK;
void main(){vN=normal;vC=col;vUv=uv;vK=kind;vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const bakeFrag = /* glsl */`precision highp float; in vec3 vN, vC, vP; in vec2 vUv, vK; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
${GLSL_NOISE}
void main(){
  vec3 n=normalize(vN); vec3 c=vC; float t=vUv.x, a=abs(vUv.y), k=vK.x, tr=.8;
  float sd=vK.y*97.; float m=fbm2(vP.xy*26.+sd);
  c*=.72+.56*m;
  if(k<.5||k>2.5&&k<3.5){ // leaf blade with midrib and side veins
    float cnt=k<.5?9.:70.; float ph=t*cnt-a*(k<.5?1.6:.6)+vK.y; float fr=abs(fract(ph)-.5)*2.; float vein=smoothstep(.80,1.,fr)*(1.-a*.6);
    float mid=smoothstep(.10,.03,a);
    c=mix(c,c*1.45+vec3(.012,.018,.0),vein*.55); c=mix(c,vec3(.2,.26,.08),mid*(k<.5?.55:0.));
    n.xy+=vec2(cos(ph*6.283),sin(ph*6.283)*.4)*.10*(1.-a); tr*=1.-mid*.6-vein*.25;
    c*=mix(1.,.82,smoothstep(.7,1.,a)); float hole=smoothstep(.74,.80,fbm2(vP.xy*13.+sd*3.)); c=mix(c,vec3(.20,.13,.04),hole*.7);
    float tipb=smoothstep(.86,1.,t)*step(.8,vK.y); c=mix(c,vec3(.24,.16,.05),tipb);
  } else if(k<1.5){ c*=.7+.6*vnoise(vP.xy*90.); tr=0.05; n.xy+=(vnoise(vP.xy*120.)-.5)*.4; }
  else if(k<2.5){ c*=.9+.3*sin(a*18.); c=mix(c,vec3(.26,.2,.07),smoothstep(.9,1.,t)*.6); n.xy*=1.1; }
  else { c*=mix(.42,1.12,smoothstep(0.,.55,t)); c*=.85+.3*step(a,.25); c=mix(c,vec3(.34,.27,.1),smoothstep(.72,1.,t)*.5); }
  if(k>4.5){ c=vC*(.75+.5*m); tr=.3; }
  float dep=clamp((vP.z+.10)*4.0,0.,1.); c*=mix(k>1.5?.62:.38,1.12,dep);
  n=normalize(n); o0=vec4(c,1.); o1=vec4(n.xy*.5+.5,clamp(tr,0.,1.),1.);
}`;

function flowers(s, n, y0, y1, r0, cols, size) {
  const r = s.r; for (let k = 0; k < n; k++) { const c = V((r() - 0.5) * r0, lerp(y0, y1, r()), 0.22 + r() * 0.05); const base = cols[Math.floor(r() * cols.length)];
    for (let i = 0; i < 16; i++) { const a = i * 2.4, q = Math.sqrt(i / 16) * size, col = i < 5 ? [0.75, 0.42, 0.04] : base; s.leaf(c.clone().add(V(Math.cos(a) * q, Math.sin(a) * q, 0.01)), V(Math.cos(a), Math.sin(a), 0), V(0, 0, 1), size * 0.7, size * 0.6, { profile: 'ellipse', droop: 0.3, seg: 3, kind: 5, col }); } }
}

function sheets() {
  const green = [0.055, 0.115, 0.022];
  return {
    broadA: sprig(11, { height: 0.76, step: 0.046, twig: 0.0045, side: 2, depth: 2, per: 2, angle: 1.0, len: 0.090, w: 0.40, profile: 'ellipse', droop: 0.55, bare: 0.1, col: green, vary: 0.34, young: 0.10 }),
    broadB: sprig(23, { height: 0.78, step: 0.040, twig: 0.004, side: 2, depth: 2, per: 2, angle: 0.95, len: 0.066, w: 0.46, profile: 'obovate', droop: 0.4, bare: 0.12, col: [0.062, 0.120, 0.024], vary: 0.36, young: 0.12 }),
    teak: sprig(31, { height: 0.68, step: 0.10, twig: 0.007, side: 2, depth: 1, per: 2, angle: 1.05, len: 0.23, w: 0.58, profile: 'ellipse', droop: 0.8, bare: 0.05, col: [0.085, 0.135, 0.032], vary: 0.26, wave: 0.12, young: 0.1 }),
    mango: sprig(43, { height: 0.74, step: 0.050, twig: 0.0045, side: 2, depth: 2, per: 2, angle: 0.95, len: 0.115, w: 0.23, profile: 'lance', droop: 0.9, bare: 0.2, col: [0.042, 0.092, 0.02], vary: 0.28, young: 0.12, youngCol: [0.20, 0.13, 0.05] }),
    bamboo: sprig(57, { height: 0.80, step: 0.058, twig: 0.0028, side: 2, depth: 2, per: 2, angle: 0.55, len: 0.13, w: 0.13, profile: 'lance', droop: 0.8, bare: 0.1, col: [0.115, 0.185, 0.04], vary: 0.3, young: 0.05, stem: [0.2, 0.2, 0.06] }),
    shola: sprig(61, { height: 0.76, step: 0.055, twig: 0.007, side: 1, per: 2, angle: 0.9, len: 0.075, w: 0.45, profile: 'obovate', droop: 0.2, bare: 0.1, col: [0.05, 0.10, 0.024], vary: 0.35, young: 0.25, youngCol: [0.24, 0.13, 0.05] }),
    lantana: sprig(73, { height: 0.74, step: 0.066, twig: 0.004, side: 1, per: 2, angle: 1.0, len: 0.105, w: 0.62, profile: 'heart', droop: 0.4, bare: 0.05, col: [0.075, 0.14, 0.03], vary: 0.28, stem: [0.12, 0.12, 0.05], extra: s => flowers(s, 3, 0.45, 0.85, 0.5, [[0.75, 0.13, 0.05], [0.7, 0.25, 0.3], [0.8, 0.35, 0.05]], 0.019) }),
    herb: (() => { const s = new Sheet(83), r = s.r; for (let k = 0; k < 9; k++) { const a = (k / 8 - 0.5) * 2.1 + (r() - 0.5) * 0.2, L = 0.3 + r() * 0.24, e = V(Math.sin(a) * L, Math.cos(a) * L * 0.95, 0.02 + r() * 0.2); s.stem(V(0, 0, 0), e, 0.008, 0.005, [0.12, 0.17, 0.05]); s.leaf(e, V(Math.sin(a) * 1.2, Math.cos(a) * 0.8 - 0.1, 0.25), V((r() - 0.5) * 0.4, 0.2, 1), 0.3 + r() * 0.08, 0.24, { profile: 'heart', droop: 0.6, cup: 0.25, col: s.tint([0.065, 0.15, 0.03], 0.2), wave: 0.08 }); } return s; })(),
    coconut: frond(97, { n: 96, from: 0.1, h: 0.30, rib: 0.008, a0: 1.15, a1: 0.45, w: 0.0135, col: [0.095, 0.16, 0.03], vary: 0.22, bend: 0.45, gap: 0.02, shape: t => Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12))), 0.6) }),
    areca: frond(101, { n: 44, from: 0.08, h: 0.17, rib: 0.007, a0: 1.05, a1: 0.5, w: 0.021, col: [0.075, 0.15, 0.03], vary: 0.18, bend: 0.3, shape: t => Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, t * 0.88 + 0.12))), 0.5) }),
    banana: bananaLeaf(107),
    fern: frond(113, { n: 52, from: 0.05, h: 0.118, rib: 0.004, a0: 1.4, a1: 1.1, w: 0.014, profile: 'lance', col: [0.08, 0.17, 0.03], vary: 0.25, bend: 0.25, stem: [0.12, 0.08, 0.03], shape: t => Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, t * 0.82 + 0.16))), 0.9) }),
    vine: (() => { const s = new Sheet(127), r = s.r; let p = V(0, 0, 0); for (let k = 0; k < 20; k++) { const q = V((k + 1) / 20, Math.sin(k * 1.3) * 0.02, 0); s.stem(p, q, 0.005, 0.005, [0.1, 0.08, 0.04]); p = q; } for (let k = 0; k < 95; k++) { const x = 0.03 + r() * 0.93, a = (r() - 0.5) * 6.28; s.leaf(V(x, (r() - 0.5) * 0.1, r() * 0.12), V(Math.cos(a) * 0.6, Math.sin(a), 0.2), V((r() - 0.5), (r() - 0.5), 1).normalize(), 0.06 + r() * 0.04, 0.05 + r() * 0.02, { profile: 'heart', droop: 0.5, col: s.tint([0.05, 0.12, 0.022], 0.35), seg: 5 }); } return s; })(),
    grass: blades(131, { n: 46, spread: 0.36, h: 0.95, w: 0.022, fan: 0.9, bend: 0.8, col: [0.13, 0.19, 0.045], dry: 0.18 }),
    egrass: blades(139, { n: 60, spread: 0.27, h: 0.94, w: 0.020, fan: 1.0, bend: 1.1, col: [0.12, 0.18, 0.045], dry: 0.2, extra: s => { const r = s.r; for (let k = 0; k < 6; k++) { const x = (r() - 0.5) * 0.3, e = V(x * 1.7, 0.8 + r() * 0.08, 0.15); s.stem(V(x, 0, 0.1), e, 0.003, 0.002, [0.3, 0.25, 0.1]); for (let j = 0; j < 26; j++) { const a = (r() - 0.5) * 1.2; s.leaf(e.clone().add(V((r() - 0.5) * 0.01, j * 0.004, 0)), V(Math.sin(a), Math.cos(a), 0), V(0, 0, 1), 0.028, 0.0045, { profile: 'lance', kind: 5, col: [0.27, 0.20, 0.11], seg: 3 }); } } } }),
  };
}

export function bakeLeafAtlas(renderer, size = 2048) {
  const rt = new THREE.WebGLRenderTarget(size, size, { count: 2, samples: 4, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
  rt.textures[0].colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: bakeVert, fragmentShader: bakeFrag, side: THREE.DoubleSide });
  const scene = new THREE.Scene(), all = sheets();
  for (const [name, s] of Object.entries(all)) {
    const [x, y, w, h] = CELLS[name], strip = ['coconut', 'areca', 'banana', 'fern', 'vine'].includes(name), m = new THREE.Mesh(s.geometry(), mat); m.frustumCulled = false;
    if (strip) { m.scale.set(w * 0.98, w * 0.98, 0.5); m.position.set(x + w * 0.01, y + h / 2, 0); } else { m.scale.set(w * 0.97, h * 0.97, 0.5); m.position.set(x + w / 2, y + h * 0.006, 0); }
    m.updateMatrix(); const g = m.geometry, p = g.attributes.position; // clip to the cell so neighbours never bleed
    for (let i = 0; i < p.count; i++) { const wx = p.getX(i) * m.scale.x + m.position.x, wy = p.getY(i) * m.scale.y + m.position.y; const e = 3 / 2048; p.setX(i, (Math.min(x + w - e, Math.max(x + e, wx)) - m.position.x) / m.scale.x); p.setY(i, (Math.min(y + h - e, Math.max(y + (strip ? e : 0), wy)) - m.position.y) / m.scale.y); }
    scene.add(m);
  }
  const cam = new THREE.OrthographicCamera(0, 1, 1, 0, -2, 2);
  renderInto(renderer, rt, scene, cam);
  scene.traverse(o => o.geometry?.dispose()); mat.dispose();
  return { map: rt.textures[0], nmap: rt.textures[1], rt };
}
export function renderInto(renderer, rt, scene, cam, layer, viewport) {
  const old = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear, sh = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false; renderer.setClearColor(0, 0); renderer.autoClear = viewport ? false : true;
  renderer.setRenderTarget(rt, layer); renderer.render(scene, cam);
  renderer.setRenderTarget(old); renderer.setClearColor(cc, ca); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = sh;
}

// Tiling bark: layers 0 rainforest, 1 fissured (teak, mango), 2 palm rings, 3 bamboo culm, 4 mossy log.
const barkFrag = /* glsl */`precision highp float; in vec2 vUv; uniform float uLayer, uOut; out vec4 o;
${GLSL_NOISE}
float pn(vec2 p,vec2 per){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 j=mod(i,per),k=mod(i+1.,per);return mix(mix(h21(j),h21(vec2(k.x,j.y)),f.x),mix(h21(vec2(j.x,k.y)),h21(k),f.x),f.y);}
float pf(vec2 u,vec2 per){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*pn(u*per+float(i)*0.,per);per*=2.;a*=.5;}return s;}
float cells(vec2 u,vec2 per){vec2 p=u*per,i=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),c=mod(i+g,per);vec2 q=g+h22(c+3.1)-f;float d=dot(q,q);if(d<a){b=a;a=d;}else if(d<b)b=d;}return sqrt(b)-sqrt(a);}
float height(vec2 u){
  float w=pf(u,vec2(4,6));
  if(uLayer<.5) return .5*pf(u+w*.02,vec2(10,14))+.22*pf(u,vec2(36,10))+.10*smoothstep(.0,.12,cells(u+vec2(w*.25,w*.12),vec2(7,3)))+.10;
  if(uLayer<1.5){ float c=cells(u+vec2(w*.16+.05*pf(u+.3,vec2(9,20)),0.),vec2(17,4)); float c2=cells(u+vec2(w*.12,0.),vec2(38,7)); return .30*smoothstep(0.,.5,c)+.22*smoothstep(0.,.45,c2)+.35*pf(u,vec2(52,9))+.25*pf(u+.2,vec2(12,5)); }
  if(uLayer<2.5){ float y=u.y*18.+w*.55; float f=fract(y); return .55*smoothstep(0.,.16,f)*(1.-.35*f)+.2*pf(u,vec2(50,8))+.12*smoothstep(0.,.1,cells(u,vec2(20,9))); }
  if(uLayer<3.5){ float f=fract(u.y*4.); float ring=exp(-pow((f-.5)*42.,2.))+.6*exp(-pow((f-.535)*50.,2.)); return .35+.5*ring+.06*pf(u,vec2(60,4)); }
  return .55*pf(u+w*.05,vec2(9,12))+.45*pf(u,vec2(40,60));
}
void main(){
  vec2 u=vUv; float h=height(u); vec3 c; float w=pf(u,vec2(5,7)), v=pf(u+.37,vec2(12,16)), fine=pf(u+.11,vec2(70,90)); float moss, rough=.9;
  if(uLayer<.5){ c=mix(vec3(.095,.075,.055),vec3(.24,.21,.17),smoothstep(.25,.8,h)); c=mix(c,vec3(.36,.37,.31),smoothstep(.56,.62,v)*.55); c=mix(c,vec3(.17,.09,.05),smoothstep(.55,.7,w)*.35); moss=smoothstep(.46,.62,w*.6+(1.-h)*.35+fine*.2); }
  else if(uLayer<1.5){ c=mix(vec3(.045,.032,.024),vec3(.23,.175,.12),smoothstep(.2,.95,h)); c=mix(c,vec3(.30,.28,.23),smoothstep(.55,.7,v)*.4); moss=smoothstep(.6,.75,w)*.5; }
  else if(uLayer<2.5){ c=mix(vec3(.13,.105,.08),vec3(.29,.25,.195),smoothstep(.1,.75,h)); c=mix(c,vec3(.38,.36,.30),smoothstep(.5,.7,v)*.5); moss=smoothstep(.62,.72,w)*.4; }
  else if(uLayer<3.5){ c=mix(vec3(.13,.17,.035),vec3(.25,.22,.06),smoothstep(.35,.7,w)); c=mix(c,vec3(.30,.29,.17),clamp((h-.45)*2.,0.,1.)); c*=.8+.4*v; moss=0.; rough=.42; }
  else { c=mix(vec3(.05,.035,.022),vec3(.17,.12,.075),h); moss=smoothstep(.38,.6,w*.7+fine*.35); }
  c=mix(c,mix(vec3(.030,.055,.010),vec3(.095,.135,.028),fine*1.3),moss*.8); rough=mix(rough,1.,moss);
  c*=.72+.55*fine; c*=mix(uLayer>1.5&&uLayer<2.5?.75:.55,1.,smoothstep(.1,.55,h));
  if(uOut<.5) o=vec4(c,1.);
  else { vec2 e=vec2(1./512.,1./1024.); float hx=height(u+vec2(e.x,0.))-height(u-vec2(e.x,0.)), hy=height(u+vec2(0.,e.y))-height(u-vec2(0.,e.y)); float hh=h+fine*.25; vec3 n=normalize(vec3(-hx*5.,-hy*5.,1.)); n.xy+=(vec2(pf(u+.21,vec2(70,90)),fine)-.47)*.5; n=normalize(n); o=vec4(n.xy*.5+.5,rough,smoothstep(.05,.6,h)); }
}`;
export function bakeBark(renderer) {
  const mk = cs => { const t = new THREE.WebGLArrayRenderTarget(512, 1024, 5, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 }); t.texture.colorSpace = cs; return t; };
  const col = mk(THREE.SRGBColorSpace), nrm = mk(THREE.NoColorSpace);
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { uLayer: { value: 0 }, uOut: { value: 0 } }, vertexShader: 'in vec3 position; out vec2 vUv; void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position,1.);}', fragmentShader: barkFrag, depthTest: false });
  const sc = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); q.frustumCulled = false; sc.add(q); const cam = new THREE.Camera();
  for (let l = 0; l < 5; l++) { mat.uniforms.uLayer.value = l; mat.uniforms.uOut.value = 0; renderInto(renderer, col, sc, cam, l); mat.uniforms.uOut.value = 1; renderInto(renderer, nrm, sc, cam, l); }
  mat.dispose(); return { map: col.texture, nmap: nrm.texture };
}
