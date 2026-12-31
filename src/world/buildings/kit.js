// Geometry builder: everything is appended to one indexed buffer per chunk, tagged per vertex with its surface.
import * as THREE from 'three';
import { L, TILE_M, NEUTRAL } from './materials.js';
import { rng } from '../../core/layout.js';
export { L };
const lin = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const cache = new Map();
export function rgb(c) { if (Array.isArray(c)) return c; let r = cache.get(c); if (!r) cache.set(c, r = [lin((c >> 16) / 255), lin((c >> 8 & 255) / 255), lin((c & 255) / 255)]); return r; }
const V = (x, y, z) => [x, y, z], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], len = a => Math.hypot(a[0], a[1], a[2]);
export const vec = { V, sub, cross, nrm, lerp, len };

export class Builder {
  constructor(name = '', seed = 1) {
    this.name = name; this.R = rng(seed); this.nv = 0; this.ni = 0; this.cap = 4096; this.icap = 8192;
    this.P = new Float32Array(this.cap * 3); this.N = new Int8Array(this.cap * 4); this.U = new Float32Array(this.cap * 2); this.C = new Uint8Array(this.cap * 4); this.D = new Float32Array(this.cap * 4); this.I = new Uint32Array(this.icap);
    this.M = new THREE.Matrix4(); this.stack = []; this.ground = 0; this.ao = 1; this.mat(L.PLASTER);
  }
  // surface state. tint is a hex/sRGB or linear array; neutral layers are normalised so the tint is the colour you get
  mat(layer, tint = 0xffffff, wear = 0, emis = 0) { this.layer = layer; const c = rgb(tint), k = NEUTRAL.has(layer) ? 1.22 : 1; this.tint = [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)]; this.wear = wear; this.emis = emis; this.ts = layer < 40 ? 1 / TILE_M[layer] : 1; return this; }
  shade(k) { this.tint = this.tint.map(c => Math.min(1, c * k)); return this; }
  push() { this.stack.push(this.M.clone()); return this; }
  pop() { this.M = this.stack.pop(); return this; }
  move(x, y, z) { this.M.multiply(T1.makeTranslation(x, y, z)); return this; }
  ry(a) { this.M.multiply(T1.makeRotationY(a)); return this; }
  rx(a) { this.M.multiply(T1.makeRotationX(a)); return this; }
  rz(a) { this.M.multiply(T1.makeRotationZ(a)); return this; }
  scale(x, y = x, z = x) { this.M.multiply(T1.makeScale(x, y, z)); return this; }
  // start an object at a world position; h (used for damp, moss and splash) is measured from y
  place(x, y, z, rot = 0) { this.M.makeRotationY(rot).setPosition(x, y, z); this.ground = y; this.stack.length = 0; return this; }
  v(x, y, z, nx, ny, nz, u, v) {
    if (this.nv === this.cap) this._grow(); const e = this.M.elements, i = this.nv++, wy = e[1] * x + e[5] * y + e[9] * z + e[13];
    this.P[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; this.P[i * 3 + 1] = wy; this.P[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    const a = e[0] * nx + e[4] * ny + e[8] * nz, b = e[1] * nx + e[5] * ny + e[9] * nz, c = e[2] * nx + e[6] * ny + e[10] * nz, l = 127 / (Math.hypot(a, b, c) || 1);
    this.N[i * 4] = a * l; this.N[i * 4 + 1] = b * l; this.N[i * 4 + 2] = c * l; this.U[i * 2] = u; this.U[i * 2 + 1] = v;
    const t = this.tint; this.C[i * 4] = Math.sqrt(t[0]) * 255; this.C[i * 4 + 1] = Math.sqrt(t[1]) * 255; this.C[i * 4 + 2] = Math.sqrt(t[2]) * 255; this.C[i * 4 + 3] = this.ao * 255;
    this.D[i * 4] = this.layer; this.D[i * 4 + 1] = wy - this.ground; this.D[i * 4 + 2] = this.wear; this.D[i * 4 + 3] = this.emis; return i;
  }
  _grow() { this.cap *= 2; for (const [k, n, T] of [['P', 3, Float32Array], ['N', 4, Int8Array], ['U', 2, Float32Array], ['C', 4, Uint8Array], ['D', 4, Float32Array]]) { const a = new T(this.cap * n); a.set(this[k]); this[k] = a; } }
  t(a, b, c) { if (this.ni + 3 > this.icap) { this.icap *= 2; const a = new Uint32Array(this.icap); a.set(this.I); this.I = a; } this.I[this.ni++] = a; this.I[this.ni++] = b; this.I[this.ni++] = c; }
  // counter-clockwise quad; uv = [[u,v]x4] or omitted (metric, from the first edge)
  quad(a, b, c, d, uv, n) {
    n = n || nrm(cross(sub(c, a), sub(d, b)));
    if (!uv) { const s = this.ts, w = len(sub(b, a)) * s, h = len(sub(d, a)) * s, o = this.R(), q = this.R(); uv = [[o, q], [o + w, q], [o + w, q + h], [o, q + h]]; }
    const i = this.v(...a, ...n, ...uv[0]); this.v(...b, ...n, ...uv[1]); this.v(...c, ...n, ...uv[2]); this.v(...d, ...n, ...uv[3]); this.t(i, i + 1, i + 2); this.t(i, i + 2, i + 3); return this;
  }
  tri(a, b, c, uv) { const n = nrm(cross(sub(b, a), sub(c, a))), s = this.ts; uv = uv || [[0, 0], [len(sub(b, a)) * s, 0], [len(sub(c, a)) * s * .5, len(sub(c, a)) * s]]; const i = this.v(...a, ...n, ...uv[0]); this.v(...b, ...n, ...uv[1]); this.v(...c, ...n, ...uv[2]); this.t(i, i + 1, i + 2); return this; }
  // convex polygon in a plane, uv projected on axes ux, uy (unit vectors)
  poly(pts, ux, uy, ou = 0, ov = 0) { const n = nrm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))), s = this.ts, i0 = this.nv; for (const p of pts) this.v(...p, ...n, (p[0] * ux[0] + p[1] * ux[1] + p[2] * ux[2]) * s + ou, (p[0] * uy[0] + p[1] * uy[1] + p[2] * uy[2]) * s + ov); for (let k = 1; k < pts.length - 1; k++) this.t(i0, i0 + k, i0 + k + 1); return this; }
  // box standing on y, centred on x,z. b = chamfer. The grain (v axis) follows the longest side.
  box(x, y, z, w, h, d, b = 0, skip = '') {
    const X = w / 2, Z = d / 2, y1 = y + h, s = this.ts, o = this.R(), q = this.R(), gr = GRAIN.has(this.layer), lx = gr && w >= h && w >= d, lz = gr && !(w >= h && w >= d) && d > h;
    const f = (p, n, a, bb, swap) => { const A = a * s, B = bb * s, i = this.v(...p[0], ...n, o, q); swap ? (this.v(...p[1], ...n, o, q + A), this.v(...p[2], ...n, o + B, q + A), this.v(...p[3], ...n, o + B, q)) : (this.v(...p[1], ...n, o + A, q), this.v(...p[2], ...n, o + A, q + B), this.v(...p[3], ...n, o, q + B)); this.t(i, i + 1, i + 2); this.t(i, i + 2, i + 3); };
    const e = b;
    if (!skip.includes('f')) f([[x - X + e, y + e, z + Z], [x + X - e, y + e, z + Z], [x + X - e, y1 - e, z + Z], [x - X + e, y1 - e, z + Z]], [0, 0, 1], w, h, lx);
    if (!skip.includes('b')) f([[x + X - e, y + e, z - Z], [x - X + e, y + e, z - Z], [x - X + e, y1 - e, z - Z], [x + X - e, y1 - e, z - Z]], [0, 0, -1], w, h, lx);
    if (!skip.includes('r')) f([[x + X, y + e, z + Z - e], [x + X, y + e, z - Z + e], [x + X, y1 - e, z - Z + e], [x + X, y1 - e, z + Z - e]], [1, 0, 0], d, h, lz);
    if (!skip.includes('l')) f([[x - X, y + e, z - Z + e], [x - X, y + e, z + Z - e], [x - X, y1 - e, z + Z - e], [x - X, y1 - e, z - Z + e]], [-1, 0, 0], d, h, lz);
    if (!skip.includes('t')) f([[x - X + e, y1, z + Z - e], [x + X - e, y1, z + Z - e], [x + X - e, y1, z - Z + e], [x - X + e, y1, z - Z + e]], [0, 1, 0], w, d, lx);
    if (!skip.includes('u')) f([[x - X + e, y, z - Z + e], [x + X - e, y, z - Z + e], [x + X - e, y, z + Z - e], [x - X + e, y, z + Z - e]], [0, -1, 0], w, d, lx);
    if (e) {
      const k = [-1, 1];
      for (const i of k) for (const j of k) {
        this._ch([x + i * (X - e), 0, z + j * Z], [x + i * X, 0, z + j * (Z - e)], y + e, y1 - e, [i, 0, j], i * j > 0);
        const yy = j > 0 ? y1 : y, yi = j > 0 ? y1 - e : y + e;
        this._e([x - X + e, yy, z + i * (Z - e)], [x + X - e, yy, z + i * (Z - e)], [x + X - e, yi, z + i * Z], [x - X + e, yi, z + i * Z], [0, j, i]);
        this._e([x + i * (X - e), yy, z - Z + e], [x + i * (X - e), yy, z + Z - e], [x + i * X, yi, z + Z - e], [x + i * X, yi, z - Z + e], [i, j, 0]);
      }
    }
    return this;
  }
  _ch(a, b, y0, y1, n) { this._e([a[0], y0, a[2]], [b[0], y0, b[2]], [b[0], y1, b[2]], [a[0], y1, a[2]], n); }
  _e(a, b, c, d, n) { n = nrm(n); const g = cross(sub(b, a), sub(c, a)); if (g[0] * n[0] + g[1] * n[1] + g[2] * n[2] < 0) { const t = b; b = d; d = t; } const s = this.ts, i = this.v(...a, ...n, 0, 0); this.v(...b, ...n, len(sub(b, a)) * s, 0); this.v(...c, ...n, len(sub(b, a)) * s, len(sub(c, b)) * s); this.v(...d, ...n, 0, len(sub(d, a)) * s); this.t(i, i + 1, i + 2); this.t(i, i + 2, i + 3); }
  // tapered cylinder between two points
  rod(a, b, r0, r1 = r0, seg = 6, caps = false) {
    const ax = nrm(sub(b, a)), t = Math.abs(ax[1]) > .9 ? [1, 0, 0] : [0, 1, 0], u = nrm(cross(t, ax)), w = cross(ax, u), l = len(sub(b, a)) * this.ts, per = Math.max(1, Math.round(Math.PI * 2 * Math.max(r0, r1) * this.ts)) , o = this.R(), i0 = this.nv, sl = (r0 - r1) / (len(sub(b, a)) || 1);
    for (let i = 0; i <= seg; i++) { const q = i / seg * Math.PI * 2, c = Math.cos(q), s = Math.sin(q), n = [u[0] * c + w[0] * s + ax[0] * sl, u[1] * c + w[1] * s + ax[1] * sl, u[2] * c + w[2] * s + ax[2] * sl], d = [u[0] * c + w[0] * s, u[1] * c + w[1] * s, u[2] * c + w[2] * s], uu = o + i / seg * per * (r0 < .04 ? .2 : 1); this.v(a[0] + d[0] * r0, a[1] + d[1] * r0, a[2] + d[2] * r0, ...n, uu, o); this.v(b[0] + d[0] * r1, b[1] + d[1] * r1, b[2] + d[2] * r1, ...n, uu, o + l); }
    for (let i = 0; i < seg; i++) { const k = i0 + i * 2; this.t(k, k + 2, k + 3); this.t(k, k + 3, k + 1); }
    if (caps) for (const [p, r, s] of [[a, r0, -1], [b, r1, 1]]) { const c = this.v(...p, ax[0] * s, ax[1] * s, ax[2] * s, .5, .5); for (let i = 0; i <= seg; i++) { const q = i / seg * Math.PI * 2, C = Math.cos(q) * r, S = Math.sin(q) * r; this.v(p[0] + u[0] * C + w[0] * S, p[1] + u[1] * C + w[1] * S, p[2] + u[2] * C + w[2] * S, ax[0] * s, ax[1] * s, ax[2] * s, .5 + C * this.ts, .5 + S * this.ts); if (i) s > 0 ? this.t(c, c + i, c + i + 1) : this.t(c, c + i + 1, c + i); } }
    return this;
  }
  path(pts, r, seg = 4) { for (let i = 0; i < pts.length - 1; i++) this.rod(pts[i], pts[i + 1], r, r, seg); return this; }
  // surface of revolution about the y axis at x,z: profile [[r,y],...] from bottom to top
  lathe(x, z, prof, seg = 12, a0 = 0, a1 = Math.PI * 2) {
    const i0 = this.nv, m = prof.length, s = this.ts, rm = Math.max(...prof.map(p => p[0])), per = Math.max(1, Math.round(rm * (a1 - a0) * s)); let l = 0;
    for (let j = 0; j < m; j++) { const p = prof[j], pa = prof[Math.max(0, j - 1)], pb = prof[Math.min(m - 1, j + 1)], dr = pb[0] - pa[0], dy = pb[1] - pa[1], q = Math.hypot(dr, dy) || 1; if (j) l += Math.hypot(p[0] - pa[0], p[1] - pa[1]); for (let i = 0; i <= seg; i++) { const a = a0 + (a1 - a0) * i / seg, c = Math.cos(a), sn = Math.sin(a); this.v(x + c * p[0], p[1], z - sn * p[0], c * dy / q, -dr / q, -sn * dy / q, i / seg * per, l * s); } }
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < seg; i++) { const k = i0 + j * (seg + 1) + i; this.t(k, k + 1, k + seg + 2); this.t(k, k + seg + 2, k + seg + 1); } return this;
  }
  ball(x, y, z, rx, ry = rx, rz = rx, seg = 10, rings = 6) { this.push().move(x, y, z).scale(1, 1, rz / rx); const p = []; for (let i = 0; i <= rings; i++) { const a = i / rings * Math.PI; p.push([Math.max(.0001, Math.sin(a) * rx), -Math.cos(a) * ry]); } this.lathe(0, 0, p, seg); return this.pop(); }
  // smooth parametric sheet f(u,v)->[x,y,z]; su, sv = size in metres for uv
  sheet(f, nu, nv, su = 1, sv = 1, both = true) {
    const s = this.ts, e = 1e-3, o = this.R();
    for (const side of both ? [1, -1] : [1]) { const i0 = this.nv;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = f(u, v), a = sub(f(Math.min(1, u + e), v), f(Math.max(0, u - e), v)), b = sub(f(u, Math.min(1, v + e)), f(u, Math.max(0, v - e))), n = nrm(cross(a, b)); this.v(...p, n[0] * side, n[1] * side, n[2] * side, o + u * su * s, v * sv * s); }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = i0 + j * (nu + 1) + i, q = k + nu + 1; side > 0 ? (this.t(k, k + 1, q + 1), this.t(k, q + 1, q)) : (this.t(k, q + 1, k + 1), this.t(k, q, q + 1)); } } return this;
  }
  // sign from the atlas cell, facing +z, centred on x, bottom at y
  sign(cell, x, y, z, w, h, emis = 0) { const s = [this.layer, this.tint, this.wear, this.emis, this.ts]; this.layer = 40; this.tint = [1, 1, 1]; this.emis = emis; const [u0, v0, u1, v1] = cell; this.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]); [this.layer, this.tint, this.wear, this.emis, this.ts] = s; return this; }

  // wall in the local xy plane facing +z at z=0, from x0..x1, y0..y1 with rectangular openings {x,y,w,h} (x centre, y bottom).
  wall(x0, x1, y0, y1, ops = [], { depth = .2, dado = 0, dadoTint, reveal = true } = {}) {
    const s = this.ts, xs = new Set([x0, x1]), ys = new Set([y0, y1]); if (dado) ys.add(y0 + dado);
    for (const o of ops) { xs.add(o.x - o.w / 2); xs.add(o.x + o.w / 2); ys.add(o.y); ys.add(o.y + o.h); }
    const X = [...xs].sort((a, b) => a - b), Y = [...ys].sort((a, b) => a - b), t0 = this.tint, l0 = this.layer, ou = this.R();
    for (let j = 0; j < Y.length - 1; j++) for (let i = 0; i < X.length - 1; i++) {
      const a = X[i], b = X[i + 1], c = Y[j], d = Y[j + 1], mx = (a + b) / 2, my = (c + d) / 2; if (b - a < 1e-4 || d - c < 1e-4 || ops.some(o => Math.abs(mx - o.x) < o.w / 2 && my > o.y && my < o.y + o.h)) continue;
      const dd = dado && my < y0 + dado; if (dd) { const S = [this.layer, this.wear, this.ts]; this.mat(L.PLASTER, dadoTint, this.wear); } this.quad([a, c, 0], [b, c, 0], [b, d, 0], [a, d, 0], [[a, c], [b, c], [b, d], [a, d]].map(p => [p[0] * this.ts + ou, p[1] * this.ts]), [0, 0, 1]); if (dd) { this.layer = l0; this.tint = t0; this.ts = s; }
    }
    if (reveal) for (const o of ops) { const a = o.x - o.w / 2, b = o.x + o.w / 2, c = o.y, d = o.y + o.h, q = -depth, ao = this.ao; this.ao = ao * .75; this.quad([a, c, 0], [a, c, q], [a, d, q], [a, d, 0]); this.quad([b, c, q], [b, c, 0], [b, d, 0], [b, d, q]); this.quad([a, d, q], [b, d, q], [b, d, 0], [a, d, 0]); this.quad([a, c, 0], [b, c, 0], [b, c, q], [a, c, q]); this.ao = ao; }
    return this;
  }

  // Mangalore tiled slope. a,b = eave left/right, c,d = ridge right/left (seen from outside). Real courses with lips; wavy eave row.
  tiles(a, b, c, d, { tint = 0xffffff, wear = .5, eave = true, sag = .035 } = {}) {
    const R = this.R, E = nrm(sub(b, a)), N0 = nrm(cross(sub(b, a), sub(len(sub(c, d)) > .01 ? d : c, a))), up = cross(N0, E), Ls = up[0] * (d[0] - a[0]) + up[1] * (d[1] - a[1]) + up[2] * (d[2] - a[2]), n = Math.max(2, Math.round(Ls / .32));
    const base = rgb(tint), X = p => (p[0] - a[0]) * E[0] + (p[1] - a[1]) * E[1] + (p[2] - a[2]) * E[2], tw = .22, sg = (x, t) => -sag * (Math.sin(x * .9 + a[0] * 3) * .5 + .5 + .5 * Math.sin(x * 2.3 + t * 4)) * Math.sin(Math.min(1, t * 1.1 + .05) * 3.1);
    const add = (p, k) => [p[0] + N0[0] * k, p[1] + N0[1] * k, p[2] + N0[2] * k];
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, l0 = lerp(a, d, t0), r0 = lerp(b, c, t0), l1 = lerp(a, d, t1), r1 = lerp(b, c, t1), w0 = len(sub(r0, l0)), row = Math.floor(R() * 4), ou = Math.floor(R() * 6) / 6, seg = Math.max(1, Math.round(w0 / 1.1)), jig = (R() - .5) * .012;
      if (i === 0 && eave) { this._eave(l0, r0, l1, r1, N0, X, tw, sg, base, wear, ou, row); continue; }
      const k = .85 + R() * .3; this.mat(L.TILE, base.map(v => v * k), wear); const i0 = this.nv;
      for (let s = 0; s <= seg; s++) { const q = s / seg, p0 = lerp(l0, r0, q), p1 = lerp(l1, r1, q), x0 = X(p0), x1 = X(p1), A = add(p0, .042 + sg(x0, t0) + jig), B = add(p1, .006 + sg(x1, t1)); this.v(...A, ...N0, x0 / tw / 6 + ou, row / 4 + .012); this.v(...B, ...N0, x1 / tw / 6 + ou, row / 4 + .25); }
      for (let s = 0; s < seg; s++) { const q = i0 + s * 2; this.t(q, q + 2, q + 3); this.t(q, q + 3, q + 1); }
      if (eave !== 'hip') for (const [p0, p1, sd] of [[l0, l1, -1], [r0, r1, 1]]) { const nn = [E[0] * sd, E[1] * sd, E[2] * sd], a0 = this.v(...add(p0, -.05), ...nn, 0, 0), a1 = this.v(...add(p0, .042 + sg(X(p0), t0) + jig), ...nn, 0, .03), a2 = this.v(...add(p1, .01 + sg(X(p1), t1)), ...nn, .2, .03), a3 = this.v(...add(p1, -.05), ...nn, .2, 0); sd > 0 ? (this.t(a0, a3, a2), this.t(a0, a2, a1)) : (this.t(a0, a2, a3), this.t(a0, a1, a2)); }
      this.shade(.42); const j0 = this.nv, dn = nrm([-up[0] + N0[0] * .3, -up[1] + N0[1] * .3, -up[2] + N0[2] * .3]);
      for (let s = 0; s <= seg; s++) { const p0 = lerp(l0, r0, s / seg), x0 = X(p0); this.v(...add(p0, sg(x0, t0) - .005), ...dn, x0 / tw / 6 + ou, row / 4 + .02); this.v(...add(p0, .042 + sg(x0, t0) + jig), ...dn, x0 / tw / 6 + ou, row / 4 + .05); }
      for (let s = 0; s < seg; s++) { const q = j0 + s * 2; this.t(q, q + 2, q + 3); this.t(q, q + 3, q + 1); }
    }
    return this;
  }
  _eave(l0, r0, l1, r1, N0, X, tw, sg, base, wear, ou, row) {
    const w = len(sub(r0, l0)), nt = Math.max(1, Math.round(w / tw)), E = nrm(sub(r0, l0)), prof = [[0, .034], [.17, .004], [.36, .012], [.5, .026], [.64, .012], [.83, .004]], add = (p, k) => [p[0] + N0[0] * k, p[1] + N0[1] * k, p[2] + N0[2] * k], down = nrm(sub(l0, lerp(l1, r1, 0)));
    for (let i = 0; i < nt; i++) {
      const kk = .7 + this.R() * .5, drop = this.R() * .02; this.mat(L.TILE, base.map(v => v * kk), wear); const i0 = this.nv, m = prof.length;
      for (let k = 0; k <= m; k++) { const pr = prof[k % m], f = (i + (k === m ? 1 : pr[0])) / nt, p0 = lerp(l0, r0, f), p1 = lerp(l1, r1, f), x0 = X(p0), h = pr[1] + .03 + sg(x0, 0), a = prof[(k + m - 1) % m], b = prof[(k + 1) % m], sl = (b[1] - a[1]) / (((b[0] - a[0] + 1) % 1) * tw), nn = nrm([N0[0] - E[0] * sl, N0[1] - E[1] * sl, N0[2] - E[2] * sl]), q0 = add([p0[0] + down[0] * drop, p0[1] + down[1] * drop, p0[2] + down[2] * drop], h), u = x0 / tw / 6 + ou; this.v(...q0, ...nn, u, row / 4 + .012); this.v(...add(p1, pr[1] * .6 + .008 + sg(X(p1), .05)), ...nn, u, row / 4 + .25); }
      for (let k = 0; k < m; k++) { const q = i0 + k * 2; this.t(q, q + 2, q + 3); this.t(q, q + 3, q + 1); }
      this.shade(.8); const j0 = this.nv; for (let k = 0; k <= m; k++) { const q = (i0 + k * 2) * 3, P = this.P; const x = P[q], y = P[q + 1], z = P[q + 2]; this._raw(x, y - .022, z, down, .1, row / 4 + .02); this._raw(x, y, z, down, .1, row / 4 + .06); }
      for (let k = 0; k < m; k++) { const q = j0 + k * 2; this.t(q, q + 2, q + 3); this.t(q, q + 3, q + 1); }
    }
  }
  _raw(x, y, z, n, u, v) { const i = this.v(0, 0, 0, ...n, u, v); this.P[i * 3] = x; this.P[i * 3 + 1] = y; this.P[i * 3 + 2] = z; this.D[i * 4 + 1] = y - this.ground; }
  // half-round ridge tiles from a to b
  ridge(a, b, r = .12, tint = 0xffffff, wear = .6) {
    const l = len(sub(b, a)), n = Math.max(1, Math.round(l / .36)), E = nrm(sub(b, a)), S = nrm(cross(E, [0, 1, 0])), U = cross(S, E), base = rgb(tint);
    for (let i = 0; i < n; i++) { const k = .75 + this.R() * .45; this.mat(L.TILE, base.map(v => v * k), wear); const p = lerp(a, b, i / n), q = lerp(a, b, (i + 1.12) / n), i0 = this.nv, r0 = r * 1.1, r1 = r * .92, ou = this.R(); for (let j = 0; j <= 6; j++) { const g = j / 6 * Math.PI, c = Math.cos(g), s = Math.sin(g), nn = [S[0] * c + U[0] * s, S[1] * c + U[1] * s, S[2] * c + U[2] * s]; this.v(p[0] + nn[0] * r0, p[1] + nn[1] * r0 - .03, p[2] + nn[2] * r0, ...nn, ou + j * .012, .1); this.v(q[0] + nn[0] * r1, q[1] + nn[1] * r1 - .03, q[2] + nn[2] * r1, ...nn, ou + j * .012, .22); } for (let j = 0; j < 6; j++) { const z = i0 + j * 2; this.t(z, z + 3, z + 2); this.t(z, z + 1, z + 3); } }
    return this;
  }
  get tris() { return this.ni / 3; }
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.nv, col = this.C.slice(0, n * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, n * 4), 4, true)); g.setAttribute('aUv', new THREE.BufferAttribute(this.U.slice(0, n * 2), 2));
    g.setAttribute('aC', new THREE.BufferAttribute(col, 4, true)); g.setAttribute('aD', new THREE.BufferAttribute(this.D.slice(0, n * 4), 4)); g.setIndex(new THREE.BufferAttribute(this.I.slice(0, this.ni), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
const T1 = new THREE.Matrix4(), GRAIN = new Set([L.PLANK, L.TIMBER, L.BAMBOO, L.THATCH]);

/* ---------- joinery shared by houses and shops ---------- */
// window in a wall opening (local wall frame, z=0 outer face)
export function windowUnit(b, o, { wood = 0x5a3a22, open = .5, lit = 0, bars = true, depth = .2, sill = true } = {}) {
  const { x, y, w, h } = o, R = b.R, ao = b.ao;
  b.ao = ao * .8; b.mat(L.GLASS, lit ? 0xffb060 : 0xffffff, 0, lit); b.quad([x - w / 2, y, -depth + .01], [x + w / 2, y, -depth + .01], [x + w / 2, y + h, -depth + .01], [x - w / 2, y + h, -depth + .01]);
  b.mat(L.PAINT, wood, .3); const f = .07, z = -depth * .45; b.box(x - w / 2 + f / 2, y, z, f, h, .09); b.box(x + w / 2 - f / 2, y, z, f, h, .09); b.box(x, y, z, w, f, .09); b.box(x, y + h - f, z, w, f, .09); b.box(x, y + h * .66, z, w, f * .8, .07); if (w > 1.15) b.box(x, y, z, f, h, .08);
  if (bars) { b.mat(L.STEEL, 0x8a8078); const n = Math.round(w / .13); for (let i = 1; i < n; i++) b.rod([x - w / 2 + w * i / n, y + .05, z - .02], [x - w / 2 + w * i / n, y + h - .05, z - .02], .008, .008, 4); }
  b.ao = ao;
  if (open !== null) for (const s of [-1, 1]) { const a = (R() < open ? 1.5 + R() * 1.1 : .02 + R() * .12) , lw = w / 2 - .02; b.push().move(x + s * w / 2, y, .02).ry(s > 0 ? a : -a); const cx = -s * lw / 2; b.mat(L.PAINT, wood, .45); b.box(cx, .01, .0, lw, h - .02, .032); for (const yy of [.03, h * .5 - .04, h - .11]) b.box(cx, yy, .024, lw, .08, .02); b.box(cx - lw / 2 + .035, .02, .024, .07, h - .04, .02); b.box(cx + lw / 2 - .035, .02, .024, .07, h - .04, .02); b.pop(); }
  if (sill) { b.mat(L.CONCRETE, 0xe8e0d0, .6); b.box(x, y - .07, .04, w + .2, .07, .16); }
}
export function doorUnit(b, o, { wood = 0x4a2c18, open = 0, lit = 0, depth = .2 } = {}) {
  const { x, y, w, h } = o, ao = b.ao; b.ao = ao * .85; b.mat(L.TIMBER, wood, .2); const f = .1; b.box(x - w / 2 + f / 2, y, -.06, f, h, .16); b.box(x + w / 2 - f / 2, y, -.06, f, h, .16); b.box(x, y + h - f, -.06, w, f, .16); b.box(x, y, -.06, w, .06, .18);
  b.ao = ao * .25; b.mat(L.PLASTER, lit ? 0xffa860 : 0x6a5a48, 0, open ? lit * .5 : 0); b.quad([x - w / 2, y, -1.2], [x + w / 2, y, -1.2], [x + w / 2, y + h, -1.2], [x - w / 2, y + h, -1.2]);
  b.ao = ao * .85; for (const s of [-1, 1]) { const a = s > 0 ? -open * 1.5 : open * .25, lw = w / 2 - f; b.push().move(x + s * (w / 2 - f), y + .06, -.1).ry(a * 1); const cx = -s * lw / 2; b.mat(L.PLANK, wood, .15); b.box(cx, 0, 0, lw, h - f - .08, .04); b.mat(L.TIMBER, wood, .15); for (const yy of [.12, .75, 1.35]) { b.box(cx, yy, .022, lw * .78, .5, .02, .012); } b.mat(L.STEEL, 0xb09050); if (s > 0) b.ball(cx - lw / 2 + .06, 1, .05, .025, .025, .025, 6, 4); b.pop(); }
  b.ao = ao;
}
// street lamp, tube light and bulb helpers register a glow point: ctx.lights.push({x,y,z,color,power})
export function worldPos(b, x, y, z) { const e = b.M.elements; return { x: e[0] * x + e[4] * y + e[8] * z + e[12], y: e[1] * x + e[5] * y + e[9] * z + e[13], z: e[2] * x + e[6] * y + e[10] * z + e[14] }; }
export function bulb(b, x, y, z, lights, power = 1) { b.mat(L.PLASTIC, 0xffe2b0, 0, 1); b.ball(x, y, z, .035, .045, .035, 7, 5); b.mat(L.PLASTIC, 0x111111); b.rod([x, y + .04, z], [x, y + .1, z], .018, .018, 5); lights && lights.push({ ...worldPos(b, x, y - .1, z), color: [1, .62, .28], power }); }
export function tube(b, x, y, z, w, lights, power = 1) { b.mat(L.PLASTIC, 0xf0f0f0); b.box(x, y, z, w + .06, .045, .05); b.mat(L.PLASTIC, 0xdff2ff, 0, .75); b.rod([x - w / 2, y - .02, z + .02], [x + w / 2, y - .02, z + .02], .016, .016, 6); lights && lights.push({ ...worldPos(b, x, y - .25, z + .2), color: [.78, .92, 1], power }); }
export function wire(b, a, c, sag, r = .012, n = 9) { const p = []; for (let i = 0; i <= n; i++) { const t = i / n, q = lerp(a, c, t); q[1] -= sag * 4 * t * (1 - t); p.push(q); } b.path(p, r, 3); }
