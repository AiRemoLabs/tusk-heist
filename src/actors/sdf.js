// Implicit surface modeller: smooth-blended primitives -> surface nets -> simplification -> smooth normals, AO, skin weights.
import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
await MeshoptSimplifier.ready;

const smooth = t => t * t * (3 - 2 * t), clamp01 = t => t < 0 ? 0 : t > 1 ? 1 : t;
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4();

export class Sdf {
  constructor() { this.p = []; this.warp = null; }
  _add(o) { this.p.push(o); return this; }
  // options: k blend radius, bone, boneB (bone at the far end of a cone), sub (carve), rot [x,y,z] radians, s weight falloff
  ell(c, r, o = {}) {
    const [cx, cy, cz] = c, [rx, ry, rz] = r; let R = null;
    if (o.rot) { _m.makeRotationFromEuler(_e.set(...o.rot)); R = _m.clone().invert().elements.slice(); }
    const ix = 1 / rx, iy = 1 / ry, iz = 1 / rz;
    this._add({ ...o, k: o.k ?? .1, c, br: Math.max(rx, ry, rz), f(x, y, z) {
      x -= cx; y -= cy; z -= cz;
      if (R) { const a = R[0] * x + R[4] * y + R[8] * z, b = R[1] * x + R[5] * y + R[9] * z; z = R[2] * x + R[6] * y + R[10] * z; x = a; y = b; }
      const a = x * ix, b = y * iy, d = z * iz, k0 = Math.sqrt(a * a + b * b + d * d), a1 = a * ix, b1 = b * iy, d1 = d * iz, k1 = Math.sqrt(a1 * a1 + b1 * b1 + d1 * d1);
      return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
    } });
    if (o.sym && !o._m) this.ell([-cx, cy, cz], r, { ...o, _m: 1, bone: o.boneR ?? o.bone, boneB: undefined, rot: o.rot && [o.rot[0], -o.rot[1], -o.rot[2]] });
    return this;
  }
  cone(a, ra, b, rb, o = {}) {
    const [ax, ay, az] = a, dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az, L2 = dx * dx + dy * dy + dz * dz || 1e-9, flat = o.flat || null;
    const t = (x, y, z) => clamp01(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / L2);
    const L = Math.sqrt(L2);
    this._add({ ...o, k: o.k ?? .1, c: [ax + dx / 2, ay + dy / 2, az + dz / 2], br: L / 2 + Math.max(ra, rb), t, f(x, y, z) {
      const u = t(x, y, z), ex = x - ax - dx * u, ey = y - ay - dy * u, ez = z - az - dz * u;
      if (flat) { const n = ex * flat[0] + ey * flat[1] + ez * flat[2], q = flat[3]; const l = Math.sqrt(Math.max(0, ex * ex + ey * ey + ez * ez - n * n + n * n * q * q)), r = ra + (rb - ra) * u; const g = Math.sqrt(ex * ex + ey * ey + ez * ez - n * n + n * n * q ** 4) || 1e-9; return l * (l - r) / g; }
      return Math.sqrt(ex * ex + ey * ey + ez * ez) - (ra + (rb - ra) * u);
    } });
    if (o.sym && !o._m) this.cone([-ax, ay, az], ra, [-b[0], b[1], b[2]], rb, { ...o, _m: 1, bone: o.boneR ?? o.bone, boneB: o.boneBR ?? o.boneB, flat: flat && [-flat[0], flat[1], flat[2], flat[3]] });
    return this;
  }
  eval(x, y, z) {
    let d = 1e3; const ps = this.p;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i], c = p.c, k = p.k, ex = x - c[0], ey = y - c[1], ez = z - c[2], e2 = ex * ex + ey * ey + ez * ez;
      if (p.sub) { const lim = p.br + k - d; if (lim < 0 || e2 > lim * lim) { if (d > -k * .0 && e2 > (p.br + k + Math.abs(d)) ** 2) continue; }
        const di = -p.f(x, y, z), h = Math.max(k - Math.abs(d - di), 0) / k; d = Math.max(d, di) + h * h * k * .25; continue; }
      const lim = d + k + p.br; if (lim < 0 || e2 > lim * lim) continue;
      const di = p.f(x, y, z), h = Math.max(k - Math.abs(d - di), 0) / k;
      d = Math.min(d, di) - h * h * k * .25;
    }
    return this.warp ? d + this.warp(x, y, z, d) : d;
  }
  grad(x, y, z, e, out) {
    const a = this.eval(x + e, y - e, z - e), b = this.eval(x - e, y - e, z + e), c = this.eval(x - e, y + e, z - e), d = this.eval(x + e, y + e, z + e);
    out[0] = a - b - c + d; out[1] = -a - b + c + d; out[2] = -a + b - c + d;
    const l = Math.hypot(out[0], out[1], out[2]) || 1; out[0] /= l; out[1] /= l; out[2] /= l; return (a + b + c + d) / 4;
  }
  weights(x, y, z, s) {
    const acc = new Map(); let dm = 1e3; const L = [];
    for (const p of this.p) { if (p.sub || p.bone === undefined) continue; const d = p.f(x, y, z); L.push([p, d]); if (d < dm) dm = d; }
    for (const [p, d] of L) {
      const w = Math.exp(-(d - dm) / (p.s ?? s)); if (w < .004) continue;
      if (p.boneB !== undefined && p.t) { const t = smooth(p.t(x, y, z)); acc.set(p.bone, (acc.get(p.bone) || 0) + w * (1 - t)); acc.set(p.boneB, (acc.get(p.boneB) || 0) + w * t); }
      else acc.set(p.bone, (acc.get(p.bone) || 0) + w);
    }
    return top4(acc);
  }
}
function top4(acc) {
  const a = [...acc].sort((p, q) => q[1] - p[1]).slice(0, 4); let t = 0; for (const e of a) t += e[1]; while (a.length < 4) a.push([0, 0]);
  return a.map(e => [e[0], e[1] / (t || 1)]);
}

// Returns a part {pos,nor,idx,si,sw,ao,n}
export function polygonize(sdf, { min, max, h, tris, tris2 = 0, s = .05, ao = .35, err = .02, aux }) {
  const nx = Math.ceil((max[0] - min[0]) / h / 4) * 4, ny = Math.ceil((max[1] - min[1]) / h / 4) * 4, nz = Math.ceil((max[2] - min[2]) / h / 4) * 4;
  const X = nx + 1, Y = ny + 1, XY = X * Y, V = new Float32Array(XY * (nz + 1)).fill(NaN), active = [];
  const lim = 2 * Math.sqrt(3) * h * 1.7;
  for (let k = 0; k < nz; k += 4) for (let j = 0; j < ny; j += 4) for (let i = 0; i < nx; i += 4)
    if (Math.abs(sdf.eval(min[0] + (i + 2) * h, min[1] + (j + 2) * h, min[2] + (k + 2) * h)) < lim) active.push(i, j, k);
  for (let a = 0; a < active.length; a += 3) for (let k = active[a + 2]; k <= active[a + 2] + 4; k++) for (let j = active[a + 1]; j <= active[a + 1] + 4; j++) for (let i = active[a]; i <= active[a] + 4; i++) {
    const q = i + j * X + k * XY; if (V[q] !== V[q]) V[q] = sdf.eval(min[0] + i * h, min[1] + j * h, min[2] + k * h);
  }
  const id = new Int32Array(V.length).fill(-1), P = [], idx = [];
  const off = [0, 1, X, X + 1, XY, XY + 1, XY + X, XY + X + 1], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let a = 0; a < active.length; a += 3) for (let k = active[a + 2]; k < active[a + 2] + 4; k++) for (let j = active[a + 1]; j < active[a + 1] + 4; j++) for (let i = active[a]; i < active[a] + 4; i++) {
    const q = i + j * X + k * XY; let m = 0; for (let c = 0; c < 8; c++) if (V[q + off[c]] < 0) m |= 1 << c;
    if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [u, v] of E) { const A = V[q + off[u]], B = V[q + off[v]]; if ((A < 0) === (B < 0)) continue; const t = A / (A - B); x += (u & 1) + t * ((v & 1) - (u & 1)); y += (u >> 1 & 1) + t * ((v >> 1 & 1) - (u >> 1 & 1)); z += (u >> 2) + t * ((v >> 2) - (u >> 2)); n++; }
    id[q] = P.length / 3; P.push(min[0] + (i + x / n) * h, min[1] + (j + y / n) * h, min[2] + (k + z / n) * h);
  }
  const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; f ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c); };
  for (let a = 0; a < active.length; a += 3) for (let k = active[a + 2]; k < active[a + 2] + 4; k++) for (let j = active[a + 1]; j < active[a + 1] + 4; j++) for (let i = active[a]; i < active[a] + 4; i++) {
    const q = i + j * X + k * XY; if (id[q] < 0) continue; const A = V[q] < 0;
    if (j && k && A !== V[q + 1] < 0) quad(id[q], id[q - X], id[q - X - XY], id[q - XY], A);
    if (i && k && A !== V[q + X] < 0) quad(id[q], id[q - XY], id[q - XY - 1], id[q - 1], A);
    if (i && j && A !== V[q + XY] < 0) quad(id[q], id[q - 1], id[q - 1 - X], id[q - X], A);
  }
  let pos = new Float32Array(P), ind = new Uint32Array(idx); const g = [0, 0, 0];
  for (let i = 0; i < pos.length; i += 3) { const d = sdf.grad(pos[i], pos[i + 1], pos[i + 2], h * .4, g); for (let c = 0; c < 3; c++) pos[i + c] -= g[c] * d; }
  if (tris && ind.length > tris * 3) ind = MeshoptSimplifier.simplify(ind, pos, 3, tris * 3, err, ['Regularize'])[0];
  // compact
  const map = new Int32Array(pos.length / 3).fill(-1); let n = 0; const keep = [];
  for (let i = 0; i < ind.length; i++) { const v = ind[i]; if (map[v] < 0) { map[v] = n++; keep.push(v); } ind[i] = map[v]; }
  const out = part(n); out.idx = ind;
  for (let i = 0; i < n; i++) {
    const v = keep[i] * 3; let x = pos[v], y = pos[v + 1], z = pos[v + 2];
    const d = sdf.grad(x, y, z, h * .45, g); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d;
    out.pos.set([x, y, z], i * 3); out.nor.set(g, i * 3);
    let o = 0, w = 1; for (const t of [.12, .3, .6, 1]) { const D = t * ao; o += w * Math.max(0, D - sdf.eval(x + g[0] * D, y + g[1] * D, z + g[2] * D)) / D; w *= .8; }
    out.aux[i * 4] = Math.max(.12, 1 - o * .42);
    const W = sdf.weights(x, y, z, s); for (let c = 0; c < 4; c++) { out.si[i * 4 + c] = W[c][0]; out.sw[i * 4 + c] = W[c][1]; }
    if (aux) aux(x, y, z, g, out.aux, i * 4);
  }
  if (tris2) out.idx2 = MeshoptSimplifier.simplify(ind, out.pos, 3, tris2 * 3, .1, ['Regularize'])[0];
  return out;
}
export function part(n) { return { n, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), si: new Uint16Array(n * 4), sw: new Float32Array(n * 4), aux: new Float32Array(n * 4), idx: null }; }

// Grid sheet: f(u,v) -> [x,y,z]; weights(u,v) -> [[bone,w]..]; aux(u,v)->[ao,mat,p,q]. wrapU closes the ring.
export function sheet(nu, nv, f, { wrap = false, weights, aux, flip = false, lod = 2 } = {}) {
  const U = nu + 1, o = part(U * (nv + 1)), idx = [], idx2 = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const q = i + j * U, u = i / nu, v = j / nv; o.pos.set(f(u, v), q * 3);
    const e = 1e-3, wr = t => wrap ? t : Math.max(0, Math.min(1, t));
    const a = f(wr(u - e), v), b = f(wr(u + e), v), c = f(u, Math.max(0, v - e)), d = f(u, Math.min(1, v + e));
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
    if (l < 1e-14) { const m = f(u, v), t = f(u, v < .5 ? .02 : .98); x = m[0] - t[0]; y = m[1] - t[1]; z = m[2] - t[2]; l = Math.hypot(x, y, z) || 1; if (flip) l = -l; }
    if (flip) l = -l; o.nor.set([x / l, y / l, z / l], q * 3);
    const W = weights ? top4(new Map(typeof weights === 'function' ? weights(u, v) : [[weights.bone ?? 0, 1]])) : [[0, 1], [0, 0], [0, 0], [0, 0]];
    for (let c = 0; c < 4; c++) { o.si[q * 4 + c] = W[c][0]; o.sw[q * 4 + c] = W[c][1]; }
    o.aux.set(aux ? (typeof aux === 'function' ? aux(u, v) : aux) : [1, 0, 0, 0], q * 4);
  }
  const emit = (S, out) => { for (let j = 0; j < nv; j += S) for (let i = 0; i < nu; i += S) { const i1 = Math.min(nu, i + S), j1 = Math.min(nv, j + S), a = i + j * U, b = i1 + j * U, c = i1 + j1 * U, d = i + j1 * U; flip ? out.push(a, c, b, a, d, c) : out.push(a, b, c, a, c, d); } };
  emit(1, idx); emit(lod, idx2); o.idx = new Uint32Array(idx); o.idx2 = new Uint32Array(idx2); return o;
}
// Tube along points with radii; ends closed to a point. pts: [[x,y,z,r]..]
export function tube(pts, sides, opt = {}) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2]))), nv = opt.segs || pts.length * 2, F = c.computeFrenetFrames(nv, false);
  const R = v => { const t = v * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(t)), q = t - i; return pts[i][3] * (1 - q) + pts[i + 1][3] * q; };
  const P = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
  return sheet(sides, nv, (u, v) => { const t = v * nv, i = Math.min(nv - 1, Math.floor(t)), q = t - i; c.getPoint(v, P); N.copy(F.normals[i]).lerp(F.normals[i + 1], q); B.copy(F.binormals[i]).lerp(F.binormals[i + 1], q); const a = u * Math.PI * 2, r = R(v), C = Math.cos(a) * r, S = Math.sin(a) * r * (opt.flat || 1); return [P.x + N.x * C + B.x * S, P.y + N.y * C + B.y * S, P.z + N.z * C + B.z * S]; }, { wrap: true, ...opt });
}
export function merge(parts) {
  let n = 0, a = 0, b = 0; for (const p of parts) { n += p.n; a += p.idx.length; b += (p.idx2 || p.idx).length; }
  const o = part(n); o.idx = new Uint32Array(a); o.idx2 = new Uint32Array(b); let v = 0, i = 0, j = 0;
  for (const p of parts) {
    for (const [k, s] of [['pos', 3], ['nor', 3], ['si', 4], ['sw', 4], ['aux', 4]]) o[k].set(p[k], v * s);
    if (p.col || o.col) { o.col ||= new Float32Array(n * 3).fill(1); if (p.col) o.col.set(p.col, v * 3); }
    for (let q = 0; q < p.idx.length; q++) o.idx[i++] = p.idx[q] + v; const l = p.idx2 || p.idx; for (let q = 0; q < l.length; q++) o.idx2[j++] = l[q] + v; v += p.n;
  }
  return o;
}
// Two geometries (near, far) that share vertex buffers.
export function toGeometry(p, scale = 1) {
  if (scale !== 1) for (let i = 0; i < p.pos.length; i++) p.pos[i] *= scale;
  const A = { position: new THREE.BufferAttribute(p.pos, 3), normal: new THREE.BufferAttribute(p.nor, 3), skinIndex: new THREE.BufferAttribute(p.si, 4), skinWeight: new THREE.BufferAttribute(p.sw, 4), aux: new THREE.BufferAttribute(p.aux, 4) };
  if (p.col) A.color = new THREE.BufferAttribute(p.col, 3);
  const mk = idx => { const g = new THREE.BufferGeometry(); for (const k in A) g.setAttribute(k, A[k]); g.setIndex(new THREE.BufferAttribute(p.n < 65535 ? new Uint16Array(idx) : idx, 1)); return g; };
  return { near: mk(p.idx), far: mk(p.idx2 || p.idx) };
}
