// Human heads: face, ears, eyes, and hair made of a thin shell plus tapered strand cards; hats. Used by human.js only.
// aux.y material ids: 0 skin, 3 leather, 4 hair shell, 5 eye, 6 metal, 7 cloth C, 9 hair strand (z along, w tone), 10 jasmine.
import * as THREE from 'three';
import { Sdf, polygonize, sheet, tube, merge, part } from './sdf.js';
import { lerp, sstep } from './rig.js';
import { rng } from '../core/layout.js';

export const HEADS = [ // jaw width, chin, nose length, nose width, cheek, brow, female, lips
  { jw: 1, ch: 1, nl: 1, nw: 1, ck: 1, br: 1, f: 0, lp: 1 }, { jw: 1.1, ch: 1.1, nl: 1.1, nw: 1.16, ck: 1.2, br: 1.2, f: 0, lp: 1.1 }, { jw: .92, ch: .95, nl: 1.12, nw: .92, ck: .8, br: 1.1, f: 0, lp: .92 }, { jw: 1.16, ch: 1.05, nl: .95, nw: 1.14, ck: 1.55, br: .8, f: 0, lp: 1.1 },
  { jw: .86, ch: .82, nl: .84, nw: .88, ck: 1.05, br: .2, f: 1, lp: 1.2 }, { jw: .94, ch: .86, nl: .9, nw: .98, ck: 1.3, br: .2, f: 1, lp: 1.15 }];

// Hairline height for angle a = |atan2(x, z + .012)|; the same formula is in the skin shader (HAIRLINE_GLSL).
export const hairline = (a, f) => { let L = f ? 1.7 - .004 * sstep(.1, .5, a) : 1.698 + .008 * sstep(.1, .55, a); L = lerp(L, f ? 1.652 : 1.632, sstep(.72, 1.06, a)); L = lerp(L, f ? 1.644 : 1.657, sstep(1.18, 1.32, a)); L = lerp(L, 1.585, sstep(1.72, 1.95, a)); return lerp(L, f ? 1.568 : 1.558, sstep(2.1, 3, a)); };
export const HAIRLINE_GLSL = /* glsl */`float hairline(float a, float f){ float L = mix(1.698 + .008*smoothstep(.1,.55,a), 1.7 - .004*smoothstep(.1,.5,a), f); L = mix(L, mix(1.632,1.652,f), smoothstep(.72,1.06,a)); L = mix(L,mix(1.657,1.644,f),smoothstep(1.18,1.32,a)); L = mix(L,1.585,smoothstep(1.72,1.95,a)); return mix(L, mix(1.558,1.568,f), smoothstep(2.1,3.,a)); }`;
const ang = (x, z) => Math.abs(Math.atan2(x, z + .012));

export function makeHeads(ix, once, setId, mirror) {
  const cranium = (s, b, f) => s.ell([0, 1.660, -.018], [.0755, .092, .094], { ...b, k: .03 }).ell([0, 1.60, .018], [f ? .0525 : .057, .078, f ? .0585 : .060], { ...b, k: .04 }).ell([0, 1.676, .036], [.057, .040, .045], { ...b, k: .03 });
  function headSdf(i) {
    return once('hs' + i, () => {
      const H = HEADS[i], s = new Sdf(), b = { bone: ix.head }, brow = .6 + .4 * H.br; cranium(s, b, H.f);
      s.cone([.0535 * H.jw, 1.584, -.004], .0125, [.019 * H.jw, 1.5405, .056], .0135 * H.ch, { ...b, sym: 1, k: .028 }).ell([0, 1.5405, .0635], [.0195 * H.ch, .0145, .0145], { ...b, k: .018 });
      s.cone([.046, 1.6135, .050], .0115 * (.75 + .25 * H.ck), [.0655, 1.624, .012], .0085, { ...b, sym: 1, k: .024 });                    // cheekbone
      s.ell([.038, 1.586, .046], [.018 * (.8 + .2 * H.ck), .024, .021], { ...b, sym: 1, k: .03 });                                       // cheek
      s.cone([.009, 1.6545, .0785], .0068 * brow, [.041, 1.6585, .0630], .0076 * brow, { ...b, sym: 1, k: .016 });                        // brow ridge
      s.ell([.0315, 1.6405, .0905], [.0185, .0125, .0125], { sub: 1, sym: 1, k: .016 });                                                  // socket
      s.cone([0, 1.6465, .0765], .0062, [0, 1.609, .0915 + .0045 * H.nl], .0066 * (.7 + .3 * H.nw), { ...b, k: .013 });                    // bridge
      s.cone([.0075, 1.632, .0700], .0065, [.0105 * H.nw, 1.607, .0785], .0075, { ...b, sym: 1, k: .014 });                               // side wall
      s.ell([0, 1.6035, .0945 + .0055 * H.nl], [.0098 * H.nw, .0082, .0082], { ...b, k: .009 }).ell([.0128 * H.nw, 1.6005, .0865], [.0062 * H.nw, .0066, .0092], { ...b, sym: 1, k: .007 });
      s.ell([.0064 * H.nw, 1.5935, .0925], [.0034, .0032, .0052], { sub: 1, sym: 1, k: .004 });
      s.ell([.0302, 1.6325, .0662], [.0148, .0126, .0126], { ...b, sym: 1, k: .010 });                                                     // lids over the eyeball
      s.ell([0, 1.5745, .0615], [.034, .026, .0225], { ...b, k: .026 });                                                                    // muzzle
      s.cone([.0045, 1.5742, .0822], .0036 * H.lp, [.0255, 1.5690, .0685], .0018, { ...b, sym: 1, k: .009 }).cone([.002, 1.5640, .0808], .0045 * H.lp, [.0225, 1.5678, .0690], .0020, { ...b, sym: 1, k: .009 });
      s.ell([0, 1.5520, .0865], [.018, .0045, .0045], { sub: 1, k: .012 });
      const n = H.f ? .047 : .057; s.cone([0, 1.43, -.028], n + .003, [0, 1.565, -.024], n - .003, { bone: ix.neck, boneB: ix.head, k: .028, s: .03 }).ell([0, 1.415, -.018], [.10, .035, .055], { bone: ix.chest, k: .04 });
      s.cone([.05, 1.572, -.034], .010, [.013, 1.44, .016], .010, { sym: 1, bone: ix.neck, k: .032 }); if (!H.f) s.ell([0, 1.497, .032], [.009, .013, .007], { bone: ix.neck, k: .022 });
      s.cone([.022, 1.492, -.046], .018, [.09, 1.418, -.040], .018, { sym: 1, bone: ix.neck, boneB: ix.chest, k: .04 });                    // trapezius
      return s;
    });
  }
  const g0 = [0, 0, 0], stick = (s, p, off) => { for (let i = 0; i < 4; i++) { const d = s.grad(p[0], p[1], p[2], .002, g0); for (let c = 0; c < 3; c++) p[c] += g0[c] * (off - d); if (Math.abs(d - off) < 2e-4) break; } return g0.slice(); };
  // list: { pts:[[x,y,z]..], n:[normal per point], w, tone, wt:(y,z)=>[[bone,w]..] }. Opaque tapered ribbons, only in the near level.
  function strands(list) {
    let nv = 0, nt = 0; for (const s of list) { nv += s.pts.length * 2; nt += (s.pts.length - 1) * 6; } const o = part(nv), idx = new Uint32Array(nt); let v = 0, t = 0; const T = new THREE.Vector3(), N = new THREE.Vector3(), S = new THREE.Vector3();
    for (const s of list) { const K = s.pts.length; for (let i = 0; i < K; i++) { const a = s.pts[Math.max(0, i - 1)], b = s.pts[Math.min(K - 1, i + 1)], p = s.pts[i], f = i / (K - 1); T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); N.set(...s.n[i]); S.crossVectors(T, N).normalize(); const w = s.w * (s.taper ? 1 - f ** 2.2 : .45 + .55 * Math.sin(Math.PI * Math.min(1, f + .25))) * .5;
        for (const q of [-1, 1]) { const j = v * 3; o.pos[j] = p[0] + S.x * w * q; o.pos[j + 1] = p[1] + S.y * w * q; o.pos[j + 2] = p[2] + S.z * w * q; const rd = s.rd ?? .5, nx = N.x + S.x * q * rd, ny = N.y + S.y * q * rd, nz = N.z + S.z * q * rd, l = Math.hypot(nx, ny, nz); o.nor[j] = nx / l; o.nor[j + 1] = ny / l; o.nor[j + 2] = nz / l; const W = s.wt ? s.wt(p[1], p[2]) : [[ix.head, 1]]; W.forEach((e, c) => { o.si[v * 4 + c] = e[0]; o.sw[v * 4 + c] = e[1]; }); o.aux.set([s.ao ?? .9, 9, f, s.tone], v * 4); v++; }
        if (i) { const e = v - 4; idx.set([e, e + 1, e + 3, e, e + 3, e + 2], t); t += 6; } } }
    o.idx = idx; o.idx2 = new Uint32Array(0); return o;
  }
  const ear = () => once('ear', () => {
    const s = new Sdf(), b = { bone: ix.head }, E = (z, y, o = 0) => [.0740 + (.008 - z * .9) * .40 + o, 1.632 + (y - 1.632) * .92, z * .9];
    s.ell(E(-.007, 1.633, -.0035), [.0036, .0285, .0170], { ...b, k: .006, rot: [-.12, -.40, 0] }).ell(E(-.001, 1.604, -.001), [.0036, .0085, .0068], { ...b, k: .006 }).ell([.0725, 1.628, -.004], [.007, .022, .011], { ...b, k: .008 });
    const hx = [[.006, 1.630], [.009, 1.643], [.006, 1.6555], [-.004, 1.6620], [-.015, 1.6590], [-.0225, 1.6485], [-.0235, 1.6345], [-.0195, 1.6205], [-.012, 1.6090], [-.004, 1.6010]]; for (let i = 0; i < hx.length - 1; i++) s.cone(E(...hx[i], .001), i ? .0029 : .002, E(...hx[i + 1], .001), i > 6 ? .0024 : .0029, { ...b, k: .0025 });
    const ax = [[-.001, 1.6525], [-.011, 1.6440], [-.0135, 1.6320], [-.0095, 1.6195], [-.001, 1.6125]]; for (let i = 0; i < 4; i++) s.cone(E(...ax[i], .0005), .0026, E(...ax[i + 1], .0005), .0026, { ...b, k: .003 });
    s.ell(E(.0085, 1.6245, .0015), [.0032, .0055, .0035], { ...b, k: .004 }).ell(E(-.0015, 1.6275, .003), [.0055, .0105, .0065], { sub: 1, k: .003 });
    const p = setId(polygonize(s, { min: [.06, 1.585, -.035], max: [.1, 1.675, .025], h: .0026, tris: 900, tris2: 60, s: .01, ao: .008, err: .005 }), 0, (x, y, z, a, k) => { a[k + 2] = .3; }); return merge([p, mirror(p)]);
  });
  function head(i) {
    return once('head' + i, () => {
      const H = HEADS[i], s = headSdf(i), R = rng(i * 97 + 5);
      const parts = [setId(polygonize(s, { min: [-.125, 1.39, -.13], max: [.125, 1.77, .13], h: .0047, tris: 4200, tris2: 620, s: .012, ao: .018, err: .02 }), 0, (x, y, z, a, k) => { a[k + 2] = 1; }), ear()];
      const st = [];
      for (const S of [1, -1]) {
        const C = [.0302 * S, 1.6322, .0662], W = .0150, up = .0045, lo = .0036, rim = X => { const t = Math.abs(X) / W; return Math.sqrt(Math.max(.05, 1 - (X / .0178) ** 2)); };
        const at = (X, Y, o) => [C[0] + X, C[1] + Y + X * S * .045, C[2] + Math.sqrt(Math.max(.05, 1 - (X / .0178) ** 2 - (Y / .0170) ** 2)) * .0142 + o - Math.max(0, X * S) * .10];
        parts.push(sheet(18, 6, (u, v) => { const a = u * 6.28318, c = Math.cos(a), q = Math.sin(a), X = c * v * W, k = 1 - c * c * .35 * v; return at(X, q * v * (q > 0 ? up : lo) * k, .0003); }, { wrap: true, flip: true, weights: { bone: ix.head }, aux: (u, v) => { const a = u * 6.28318, q = Math.sin(a), c = Math.cos(a); return [.85, 5, c * v, q * v * (q > 0 ? up : lo) / W * (1 - c * c * .35 * v)]; } }));
        // lids: a rolled edge that runs back into the socket skin
        const lid = (h, r, depth, sg) => sheet(12, 4, (u, v) => { const t = u * 2 - 1, X = t * W * 1.05, e = (1 - Math.abs(t) ** 2.3) * h, b = v * 3.0 - .2; return at(X, e + sg * (r * .8 * (1 - Math.cos(b)) + depth * v * v * (1 - t * t)), .0002 + Math.sin(b) * r * (1.05 - .6 * t * t) - .0022 * v * v); }, { flip: sg < 0, weights: { bone: ix.head }, aux: (u, v) => [lerp(.62, .95, v), 0, 1, 0] });
        parts.push(lid(up, .0014, .0020, 1), lid(-lo, .0009, .0010, -1));
        for (let j = 0; j < 16; j++) { const t = -.8 + j / 15 * 1.75, X = t * W * S, a = at(X, (1 - Math.abs(t) ** 2.3) * up + .0002, .0016), L = (.0032 + .0018 * sstep(-.3, .9, t)) * (H.f ? 1.3 : 1), n = [0, .8, .6]; st.push({ pts: [a, [a[0] + S * t * L * .35, a[1] - L * .1, a[2] + L * .7], [a[0] + S * t * L * .6, a[1] + L * .35, a[2] + L]], n: [n, n, n], w: .0007, tone: 0, taper: 1 }); }
        const nb = H.f ? 80 : 120; for (let j = 0; j < nb; j++) { const t = (j + R()) / nb, ax = lerp(.0110, .0495, t), th = lerp(.0040, .0008, t ** 1.4) * (H.f ? .45 : 1) * (.55 + .45 * sstep(0, .12, t)), y = 1.6550 + .0040 * Math.sin(Math.min(1, t * 1.25) * 2.0) - .0085 * sstep(.62, 1, t) + (R() - .5) * 2 * th, p = [ax * S, y, .08], L = .0052 + R() * .0026, up2 = lerp(.55, -.16, sstep(0, .5, t)) + (R() - .5) * .3; const q = [], n = []; for (let m = 0; m < 3; m++) { const z = [p[0] + S * L * m / 2 * (1 - .35 * up2), p[1] + L * m / 2 * up2, p[2]]; n.push(stick(s, z, .0004 + .0006 * m)); q.push(z); } st.push({ pts: q, n, w: .00055, tone: .15 + R() * .3, taper: 1 }); }
      }
      parts.push(strands(st)); return merge(parts);
    });
  }
  // ---------- hair ---------- styles: 0 side part, 1 wavy, 2 short crop, 4 bun with jasmine, 5 long plait, 9 crop under a hat
  function hair(style, i) {
    return once('hair' + style + (HEADS[i].f ? 'f' : 'm'), () => {
      const fem = style === 4 || style === 5 ? 1 : 0, s = new Sdf(), b = { bone: ix.head }, R = rng(style * 13 + 3); cranium(s, b, fem);
      const top = [.017, .021, .008, 0, .013, .012, 0, 0, 0, .004][style], sid = [.0065, .011, .0045, 0, .0085, .008, 0, 0, 0, .0045][style];
      s.warp = (x, y, z, d) => {
        if (d > .05) return 0; const a = ang(x, z), e = y - hairline(a, fem), T = lerp(sid, top, sstep(1.675, 1.735, y)) * sstep(-.004, fem ? .045 : .030, e) + .0008;
        let g = 0; if (fem) { const q = Math.atan2(x, y - 1.63); g = .0004 * Math.sin(q * 38) + .0035 * Math.exp(-((x / .0035) ** 2)) * sstep(-.06, -.02, z); }
        else if (style === 1) g = .0036 * Math.sin(x * 190 + 2.5 * Math.sin(z * 90 + y * 60)) * Math.sin(z * 170 + 2 * Math.sin(y * 110)); else g = .0014 * Math.sin(x * 260 + 3 * Math.sin(z * 45)) * sstep(1.68, 1.72, y) + (style === 0 ? .005 * Math.exp(-(((x - .032) / .004) ** 2)) * sstep(1.70, 1.72, y) * sstep(-.05, 0, z) : 0);
        const m = Math.max(d - T + g * sstep(0, .02, e), -e * .8 - .003); return m - d; };
      const cap = setId(polygonize(s, { min: [-.125, 1.53, -.16], max: [.125, 1.80, .13], h: .0062, tris: 1500, tris2: 300, s: .02, ao: .03, err: .01 }), 4), parts = [cap], L = [];
      // strands follow a flow field over the shell
      const crown = [.012, 1.765, -.055], knot = [0, 1.622, -.112], flow = p => fem ? (() => { const sd = sstep(.03, .068, Math.abs(p[0])) * sstep(1.725, 1.69, p[1]), bk = sstep(-.02, -.09, p[2]), k = Math.min(1, sd + bk * .7), l = 6; return [lerp(Math.sign(p[0]) * .010 - p[0] * .25 * (1 - bk), (knot[0] - p[0]) * l * .2, k), lerp(p[2] + .018, (knot[1] - p[1]) * l * .2 + .012 * sstep(-.02, .05, p[2]), k), lerp(-(p[1] - 1.655), (knot[2] - p[2]) * l * .2, k)]; })() : (() => { const t = sstep(1.69, 1.735, p[1]) * sstep(-.08, -.03, p[2]), sx = style === 0 ? (p[0] > .032 ? 1 : -1.3) : (p[0] - crown[0]) * 8; return [lerp(p[0] - crown[0], sx * .05, t), lerp(p[1] - crown[1], -.01, t), lerp((p[2] - crown[2]) * .7, lerp(.05, -.012, sstep(.0, .05, p[2])), t)]; })();
      const count = [620, 700, 460, 0, 560, 560, 0, 0, 0, 240][style], len = [.036, .026, .015, 0, .11, .11, 0, 0, 0, .012][style], w = [.0032, .0030, .0022, 0, .0034, .0034, 0, 0, 0, .0022][style], K = fem ? 6 : 4;
      for (let j = 0, tries = 0; j < count && tries < count * 8; tries++) {
        const c = Math.floor(R() * cap.n) * 3, p = [cap.pos[c] + (R() - .5) * .014, cap.pos[c + 1] + (R() - .5) * .014, cap.pos[c + 2] + (R() - .5) * .014], e = p[1] - hairline(ang(p[0], p[2]), fem); if (e < -.003 || (style === 9 && p[1] > 1.675) || (fem && p[2] < -.07 && R() < .5)) continue; j++;
        const n = [], q = [], l = len * (.65 + R() * .7), curl = (R() - .5) * (style === 1 ? 2.4 : .35), lift = fem ? .0005 : style === 1 ? .006 : .0030, cur = p; let nn = stick(s, cur, .0002);
        for (let m = 0; m < K; m++) { q.push(cur.slice()); n.push(nn); let f = flow(cur); const dn = f[0] * nn[0] + f[1] * nn[1] + f[2] * nn[2]; f = f.map((v, k) => v - nn[k] * dn); const fl = Math.hypot(...f) || 1; const side = [nn[1] * f[2] - nn[2] * f[1], nn[2] * f[0] - nn[0] * f[2], nn[0] * f[1] - nn[1] * f[0]]; for (let k = 0; k < 3; k++) cur[k] += (f[k] + side[k] * curl) / fl * l / (K - 1); if (fem && Math.hypot(cur[0], cur[1] - 1.622, cur[2] + .112) < .02) { n.push(nn); q.push(cur.slice()); break; } nn = stick(s, cur, .0003 + lift * Math.sin((m + 1) / K * 2.4) * (.3 + .7 * R())); }
        if (q.length > 1) L.push({ pts: q, n, w: w * (.7 + .6 * R()), tone: fem ? .2 + .5 * R() : R(), taper: 1, rd: fem ? .22 : .45 });
      }
      parts.push(strands(L));
      if (style === 4) { // coiled bun and a string of jasmine
        const B = new Sdf(); B.ell([0, 1.617, -.128], [.040, .037, .026], { ...b, k: .01 }); B.warp = (x, y, z) => { const r = Math.hypot(x, y - 1.617), q = Math.atan2(x, y - 1.617); return .0030 * Math.sin(r * 420 + q * 2 + .6 * Math.sin(q * 3)) + .0012 * Math.sin(q * 30 + r * 300); }; parts.push(setId(polygonize(B, { min: [-.05, 1.57, -.17], max: [.05, 1.665, -.09], h: .0052, tris: 620, tris2: 110, s: .02, ao: .02, err: .01 }), 4));
        for (let k = 0; k < 30; k++) { const q = -2.5 + k / 29 * 5, r = .041 + (R() - .5) * .006; parts.push(bud([Math.sin(q) * r, 1.619 + Math.cos(q) * r * .95, -.112 + (R() - .5) * .012], .0052 + R() * .0018)); }
      }
      if (style === 5) { // three-strand plait
        const Y0 = 1.622, Y1 = 1.17, cz = y => -.118 - .030 * sstep(1.60, 1.50, y) + .012 * sstep(1.36, 1.2, y), wt = y => { const h = sstep(1.50, 1.60, y), c = sstep(1.47, 1.36, y); return [[ix.head, h], [ix.neck, (1 - h) * (1 - c)], [ix.chest, c]]; };
        for (let k = 0; k < 3; k++) { const P = []; for (let m = 0; m <= 26; m++) { const t = m / 26, y = lerp(Y0, Y1, t), q = t * 33 + k * 2.094, r = lerp(.0135, .0055, t ** 1.4) * sstep(-.05, .06, t); P.push([Math.sin(q) * r * 1.15, y, cz(y) + Math.sin(q * 2) * r * .55, r * (t > .97 ? .5 : .98)]); } parts.push(tube(P, 7, { segs: 52, flat: .8, weights: (u, v) => wt(lerp(Y0, Y1, v)), aux: (u, v) => [.72 + .28 * Math.abs(Math.sin(u * 3.14)), 4, 1, 0] })); }
        const E = []; for (let m = 0; m < 26; m++) { const q = R() * 6.28, x = Math.cos(q) * .006, z = cz(Y1) + Math.sin(q) * .005, l = .06 + R() * .05, n = [Math.cos(q), .1, Math.sin(q)]; E.push({ pts: [[x, Y1 + .012, z], [x * 1.9, Y1 - l * .5, z * 1.0], [x * 1.1, Y1 - l, z]], n: [n, n, n], w: .005, tone: R(), taper: 1, wt }); } parts.push(strands(E));
        parts.push(tube([[.004, Y1 + .02, cz(Y1), .001], [.004, Y1 + .014, cz(Y1), .0085], [0, Y1 + .004, cz(Y1), .0085], [0, Y1 - .002, cz(Y1), .001]], 8, { segs: 6, weights: { bone: ix.chest }, aux: [.9, 3, 0, 0] }));
        for (let k = 0; k < 22; k++) { const q = -1.9 + k / 21 * 3.8, r = .030; parts.push(bud([Math.sin(q) * r, 1.612 + Math.cos(q) * r * .7, -.119 + (R() - .5) * .008], .0048 + R() * .0016)); }
      }
      if (fem) for (const S of [1, -1]) { const orb = (y, r, ry) => parts.push(sheet(10, 5, (u, v) => { const a = u * 6.283, b = v * Math.PI, q = Math.sin(b); return [S * .0835 + Math.cos(a) * q * r, y + Math.cos(b) * ry, .001 + Math.sin(a) * q * r]; }, { wrap: true, weights: { bone: ix.head }, aux: [1, 6, 1, 0], lod: 5 })); orb(1.6005, .0032, .0032); orb(1.5885, .0062, .0075); }
      return merge(parts);
    });
  }
  const bud = (c, r) => { const p = sheet(6, 3, (u, v) => { const a = u * 6.283, b = v * Math.PI, q = Math.sin(b); return [c[0] + Math.cos(a) * q * r, c[1] + Math.cos(b) * r, c[2] + Math.sin(a) * q * r * .8]; }, { wrap: true, weights: { bone: ix.head }, aux: [1, 10, 0, 0], lod: 3 }); return p; };
  // moustache: 0 chevron, 1 thick with swept ends, 2 trimmed; 3 short beard
  const facial = (k, i) => once(`fac${k}|${i}`, () => {
    const s = headSdf(i), R = rng(k * 7 + i + 1), L = [], n = k === 3 ? 900 : [300, 380, 190][k], wide = [.027, .031, .024][k] || 0;
    for (let j = 0; j < n; j++) {
      let p, d, l, h;
      if (k === 3) { const a = (R() - .5) * 2.7, y = lerp(1.522, 1.607, R()); p = [Math.sin(a) * .07, y, Math.cos(a) * .075 - .002]; if (y > 1.592 - .02 * Math.cos(a) + .035 * sstep(.8, 1.2, Math.abs(a)) || (Math.abs(p[0]) < .028 && y > 1.5555)) continue; d = [Math.sin(a) * .15, -1, .12]; l = .006 + R() * .004; h = .002; }
      else { const t = Math.sign(R() - .5) * R() ** 1.15, S = Math.sign(t), f = Math.abs(t); p = [t * wide, 1.5875 - .0075 * f ** 1.5 - R() * lerp(.0075, .0035, f), .1 - f * .02]; d = [S * lerp(.10, 1.25, f), lerp(-1, k === 1 ? -.05 : -.75, f), 0]; l = [.0095, .0125, .0065][k] * (.75 + .5 * R()); h = [.0026, .0038, .0016][k] * (1 - .55 * f); }
      const q = [], N = [], dl = Math.hypot(...d); for (let m = 0; m < 3; m++) { N.push(stick(s, p, .0003 + h * Math.sin((m + .35) * 1.0) * (.4 + .6 * R()))); q.push(p.slice()); for (let c = 0; c < 3; c++) p[c] += d[c] / dl * l / 2; } L.push({ pts: q, n: N, w: k === 3 ? .0011 : .0016, tone: R() * .7, taper: 1, ao: .8 });
    }
    return strands(L);
  });
  function hat(kind) {
    return once('hat' + kind, () => {
      const s = new Sdf(), b = { bone: ix.head, k: .012 }; let tris = 1100;
      if (kind === 'beret') { s.ell([0, 1.697, -.016], [.088, .040, .107], { ...b, rot: [-.10, 0, 0] }).ell([-.030, 1.722, -.022], [.110, .027, .112], { ...b, k: .035, rot: [-.10, 0, .36] }).ell([0, 1.622, 0], [.2, .055, .2], { sub: 1, k: .006 }); s.warp = (x, y, z) => .0030 * Math.sin(x * 38 + 2 * Math.sin(z * 30)) * Math.sin(z * 34 + x * 22) * sstep(1.70, 1.73, y); }
      else if (kind === 'cap') { s.ell([0, 1.690, -.018], [.088, .076, .105], b).ell([0, 1.624, 0], [.2, .05, .2], { sub: 1, k: .004 }).ell([0, 1.686, .108], [.064, .0085, .070], { ...b, k: .008, rot: [.22, 0, 0] }); }
      else { s.ell([0, 1.692, -.018], [.0865, .064, .1055], b).ell([0, 1.603, 0], [.2, .070, .2], { sub: 1, k: .005 });
        for (let k = 0; k < 3; k++) for (let i = 0; i < 14; i++) { const t = i / 14 * 6.283, c = (i + 1) / 14 * 6.283, y = q => 1.688 + k * .0135 + .010 * Math.cos(q + k) + .006 * Math.sin(q * 2 + k * 2), r = 1 - k * .055, P = q => [Math.sin(q) * .0855 * r, y(q), Math.cos(q) * .1045 * r - .018]; s.cone(P(t), .0095, P(c), .0095, { ...b, k: .006 }); }
        s.ell([.030, 1.683, -.122], [.020, .015, .014], { ...b, rot: [0, 0, .4] }).cone([.036, 1.677, -.124], .009, [.052, 1.610, -.120], .013, { ...b, k: .006, flat: [0, 0, 1, 2.6] }).cone([.026, 1.677, -.124], .009, [.018, 1.628, -.124], .012, { ...b, k: .006, flat: [0, 0, 1, 2.6] }); s.warp = (x, y, z) => .0012 * Math.sin(y * 420 + 3 * Math.sin(x * 40 + z * 30)); tris = 1900; }
      const p = setId(polygonize(s, { min: [-.17, 1.56, -.17], max: [.14, 1.81, .19], h: .0058, tris, tris2: 220, s: .02, ao: .03, err: .006 }), 7, (x, y, z, a, k) => { a[k + 2] = kind === 'wrap' ? 2 : 3; }); if (kind !== 'beret') return p;
      const bd = sheet(16, 3, (u, v) => { const a = u * 6.283, q = [0, .6, 1, 1][Math.round(v * 3)] * .0135; return [.030 + Math.cos(a) * q, 1.706 + Math.sin(a) * q * 1.15, .0850 + (v < .7 ? .010 : -.004) - (Math.cos(a) * q + .02) * .30]; }, { wrap: true, flip: true, weights: { bone: ix.head }, aux: [1, 6, 0, 0] });
      const band = sheet(32, 3, (u, v) => { const a = u * 6.283; return [Math.sin(a) * (.0885 + .0014 * Math.sin(v * 3.14)), 1.6755 + v * .010 + .006 * Math.cos(a), Math.cos(a) * (.1080 + .0014 * Math.sin(v * 3.14)) - .016]; }, { wrap: true, weights: { bone: ix.head }, aux: [.8, 3, 1, 0] });
      return merge([p, bd, band]);
    });
  }
  return { head, hair, facial, hat };
}
