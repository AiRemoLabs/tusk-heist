// Plant models: real branching (space colonisation) skinned with tubes, crowns of folded leaf cards.
import * as THREE from 'three';
import { CELLS } from './atlas.js';
import { mulberry, lerp, clamp } from './shared.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const v1 = V(), v2 = V(), v3 = V();

// Collects bark and leaf triangles. aData for bark: layer, ao, sway, moss. For leaves: flutter, phase, tint, sway.
export class Mesher {
  constructor() { this.b = { p: [], n: [], u: [], d: [], i: [] }; this.l = { p: [], n: [], u: [], d: [], i: [] }; }
  tube(path, radii, { layer = 0, sides = 6, ao = 1, sway = 0, swayTop = sway, moss = 0, vs = 2.4, us = 1.2, shape = null, cap = false } = {}) {
    const B = this.b, n = path.length; let side = null, len = 0; const base = B.p.length / 3;
    const nu = Math.max(1, Math.round(radii[0] * 6.283 / us)); // whole texture repeats round the trunk
    for (let k = 0; k < n; k++) {
      const p = path[k], d = v1.copy(path[Math.min(n - 1, k + 1)]).sub(path[Math.max(0, k - 1)]).normalize();
      if (!side) side = V(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0); side.addScaledVector(d, -side.dot(d)).normalize(); const w = v2.crossVectors(d, side);
      if (k) len += p.distanceTo(path[k - 1]); const t = k / (n - 1);
      for (let s = 0; s <= sides; s++) {
        const a = s / sides * Math.PI * 2, r = shape ? shape(a, k, radii[k], s) : radii[k], c = Math.cos(a), q = Math.sin(a);
        const nx = side.x * c + w.x * q, ny = side.y * c + w.y * q, nz = side.z * c + w.z * q;
        B.p.push(p.x + nx * r, p.y + ny * r, p.z + nz * r); B.n.push(nx, ny, nz); B.u.push(s / sides * nu * (us / 1.2), len / vs); B.d.push(layer / 8, ao, lerp(sway, swayTop, t), moss);
      }
    }
    const w1 = sides + 1; for (let k = 0; k < n - 1; k++) for (let s = 0; s < sides; s++) { const a = base + k * w1 + s, b = a + w1; B.i.push(a, b, a + 1, b, b + 1, a + 1); }
    if (cap) for (const k of [0, n - 1]) { const c = B.p.length / 3, o = base + k * w1, d = v1.copy(path[k ? n - 1 : 1]).sub(path[k ? n - 2 : 0]).normalize().multiplyScalar(k ? 1 : -1); B.p.push(path[k].x, path[k].y, path[k].z); B.n.push(d.x, d.y, d.z); B.u.push(0.5, 0.1); B.d.push(4 / 8, ao, sway, 0);
      for (let s = 0; s < sides; s++) k ? B.i.push(o + s, c, o + s + 1) : B.i.push(o + s, o + s + 1, c); }
    if (shape) this.fixNormals(base, n, w1);
  }
  fixNormals(base, n, w1) { // finite-difference normals for fluted trunks
    const { p, n: N } = this.b, g = (k, s) => { const i = (base + k * w1 + s) * 3; return V(p[i], p[i + 1], p[i + 2]); };
    for (let k = 0; k < n; k++) for (let s = 0; s < w1; s++) { const a = g(k, s === 0 ? w1 - 2 : s - 1), b = g(k, s === w1 - 1 ? 1 : s + 1), c = g(Math.max(0, k - 1), s), d = g(Math.min(n - 1, k + 1), s); const q = b.sub(a).cross(d.sub(c)).normalize().multiplyScalar(-1), i = (base + k * w1 + s) * 3; if (q.x * N[i] + q.z * N[i + 2] < 0) q.negate(); if (q.lengthSq() > 0.1) { N[i] = q.x; N[i + 1] = q.y; N[i + 2] = q.z; } }
  }
  // Folded card growing from a along d, face normal f, crown normal cn (lighting). rows = droop segments.
  card(a, d, f, len, wid, cell, { cn, ao = 1, flutter = 1, tint = 0.5, sway = 1, droop = 0.2, fold = 0.25, rows = 1, flat = false, phase = 0 } = {}) {
    const L = this.l, [cx, cy, cw, ch] = CELLS[cell], s = v2.crossVectors(d, f).normalize().clone(), base = L.p.length / 3, dir = d.clone(), p = a.clone(), cols = flat ? [-1, 1] : [-1, 0, 1], e = 2 / 2048;
    for (let k = 0; k <= rows; k++) {
      const t = k / rows, nn = v3.crossVectors(s, dir).normalize();
      for (const c of cols) {
        const h = Math.abs(c) * fold * wid * 0.5; L.p.push(p.x + s.x * c * wid * 0.5 - nn.x * h, p.y + s.y * c * wid * 0.5 - nn.y * h, p.z + s.z * c * wid * 0.5 - nn.z * h);
        const m = cn || nn; L.n.push(m.x, m.y, m.z); L.u.push(cx + e + (cw - 2 * e) * (c + 1) / 2, cy + e + (ch - 2 * e) * t); L.d.push(flutter * (0.25 + 0.75 * t), phase, tint, sway); L.ao = L.ao || []; L.ao.push(ao);
      }
      p.addScaledVector(dir, len / rows); dir.addScaledVector(nn, -droop / rows); dir.y -= droop * 0.6 / rows; dir.normalize();
    }
    const w = cols.length; for (let k = 0; k < rows; k++) for (let c = 0; c < w - 1; c++) { const i = base + k * w + c, j = i + w; L.i.push(i, i + 1, j, i + 1, j + 1, j); }
  }
  // Frond strip: cell runs along the rib. V-shaped section, bends down along its length.
  frond(a, d, len, wid, cell, { cn = null, ao = 1, droop = 1, vee = 0.35, rows = 7, tint = 0.5, sway = 1, flutter = 0.6, phase = 0, twist = 0, narrow = false, side = null } = {}) {
    const L = this.l, [cx, cy, cw, ch] = CELLS[cell], base = L.p.length / 3, dir = d.clone().normalize(), p = a.clone(), e = 2 / 2048; L.ao = L.ao || [];
    const s = V().crossVectors(dir, UP); if (side) s.copy(side); else if (s.lengthSq() < 1e-3) s.set(1, 0, 0); s.normalize().applyAxisAngle(dir, twist); const cols = narrow ? [-1, 1] : [-1, 0, 1];
    for (let k = 0; k <= rows; k++) {
      const t = k / rows, nn = V().crossVectors(s, dir).normalize(), vv = vee * (1 - t * 0.6) - t * t * 0.55; // leaflets lift near the base, hang at the tip
      for (const c of cols) {
        const w = Math.abs(c) * wid * 0.5, q = p.clone().addScaledVector(s, c * wid * 0.5 * Math.cos(vv)).addScaledVector(nn, w * Math.sin(vv)); L.p.push(q.x, q.y, q.z);
        const m = nn.clone().addScaledVector(s, -c * vv * 0.8); if (cn) m.addScaledVector(cn, 0.6); m.normalize(); L.n.push(m.x, m.y, m.z);
        L.u.push(cx + e + (cw - 2 * e) * t, cy + ch / 2 + c * (ch / 2 - e)); L.d.push(flutter * t, phase, tint, sway); L.ao.push(ao * lerp(0.6, 1, clamp(t * 2.5)));
      }
      p.addScaledVector(dir, len / rows); const horiz = Math.hypot(dir.x, dir.z); dir.y -= droop / rows * (0.35 + 1.3 * t) * (0.35 + horiz); dir.normalize();
    }
    const w = cols.length; for (let k = 0; k < rows; k++) for (let c = 0; c < w - 1; c++) { const i = base + k * w + c, j = i + w; L.i.push(i, i + 1, j, i + 1, j + 1, j); }
    return p;
  }
  static pack(o, ao) {
    if (!o.i.length) return null; const g = new THREE.BufferGeometry(), n = o.p.length / 3, nb = new Int8Array(n * 4), db = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { const l = Math.hypot(o.n[i * 3], o.n[i * 3 + 1], o.n[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) nb[i * 4 + k] = Math.round(o.n[i * 3 + k] / l * 127); nb[i * 4 + 3] = Math.round(clamp(ao ? ao[i] : 1) * 127); for (let k = 0; k < 4; k++) db[i * 4 + k] = Math.round(clamp(o.d[i * 4 + k]) * 255); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(o.p), 3)); const uv = new Float32Array(n * 3); for (let i = 0; i < n; i++) { uv[i * 3] = o.u[i * 2]; uv[i * 3 + 1] = o.u[i * 2 + 1]; uv[i * 3 + 2] = ao ? clamp(ao[i]) : clamp(o.d[i * 4 + 1]); }
    g.setAttribute('normal', new THREE.BufferAttribute(nb, 4, true)); g.setAttribute('aU', new THREE.BufferAttribute(uv, 3)); g.setAttribute('aD', new THREE.BufferAttribute(db, 4, true));
    g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(o.i), 1) : new THREE.BufferAttribute(new Uint16Array(o.i), 1)); return g;
  }
  done() { return { bark: Mesher.pack(this.b), leaf: Mesher.pack(this.l, this.l.ao) }; }
}

// Space colonisation: trunk path + attraction points -> skeleton nodes {p, parent, r, kids}
function grow(trunk, pts, { step = 0.9, reach = 6, kill = 1.5, tip = 0.035, pipe = 2.35, trunkR, from = 0.35, up = 0.08 }) {
  const nodes = trunk.map((p, i) => ({ p: p.clone(), parent: i - 1, kids: [], trunk: true })); for (let i = 1; i < nodes.length; i++) nodes[i - 1].kids.push(i);
  const start = Math.floor(nodes.length * from), near = pts.map(() => ({ d: Infinity, i: -1 })), alive = pts.map(() => true); let fresh = nodes.map((_, i) => i).slice(start);
  for (let it = 0; it < 60 && fresh.length; it++) {
    for (let k = 0; k < pts.length; k++) if (alive[k]) for (const i of fresh) { const d = pts[k].distanceTo(nodes[i].p); if (d < near[k].d) near[k] = { d, i }; if (d < kill) alive[k] = false; }
    const pull = new Map(); for (let k = 0; k < pts.length; k++) if (alive[k] && near[k].d < reach * (it < 8 ? 2.5 : 1)) { let a = pull.get(near[k].i); if (!a) pull.set(near[k].i, a = V()); a.add(v1.copy(pts[k]).sub(nodes[near[k].i].p).normalize()); }
    fresh = []; for (const [i, d] of pull) { if (nodes[i].kids.length > 3) { for (let k = 0; k < pts.length; k++) if (near[k].i === i) near[k].d = Infinity; continue; } d.normalize(); if (nodes[i].parent >= 0 && !nodes[i].trunk) d.addScaledVector(v1.copy(nodes[i].p).sub(nodes[nodes[i].parent].p).normalize(), 0.7); d.y += up; d.normalize(); nodes.push({ p: nodes[i].p.clone().addScaledVector(d, step), parent: i, kids: [] }); nodes[i].kids.push(nodes.length - 1); fresh.push(nodes.length - 1); }
  }
  for (let i = nodes.length - 1; i >= 0; i--) { const n = nodes[i]; n.r = n.kids.length ? Math.pow(n.kids.reduce((s, k) => s + Math.pow(nodes[k].r, pipe), 0), 1 / pipe) + 0.0015 : tip; }
  const k = trunkR / nodes[start].r; for (const n of nodes) n.r = Math.max(tip, n.r * lerp(1, k, clamp(n.r / nodes[start].r)));
  for (let q = 0; q < 2; q++) for (const n of nodes) if (!n.trunk && n.kids.length === 1) n.p.lerp(v1.copy(nodes[n.parent].p).add(nodes[n.kids[0]].p).multiplyScalar(0.5), 0.5);
  return nodes;
}
function chains(nodes) {
  const out = [], stack = [0]; while (stack.length) { let i = stack.pop(); const c = nodes[i].parent >= 0 ? [nodes[i].parent] : []; for (;;) { c.push(i); const ks = nodes[i].kids; if (!ks.length) break; let best = ks[0]; for (const k of ks) if (nodes[k].trunk || (!nodes[best].trunk && nodes[k].r > nodes[best].r)) best = k; for (const k of ks) if (k !== best) stack.push(k); i = best; } out.push(c); } return out;
}

// Broadleaf tree. spec: height, trunkR, clear (fraction without branches), lobes [count, spread radius, crown bottom, lobe r], fins...
export function broadleaf(seed, o) {
  const r = mulberry(seed), H = o.height, R = o.radius, top = H - R * o.flat * 0.75, trunk = [], bend = V((r() - 0.5) * o.lean, 0, (r() - 0.5) * o.lean), nT = Math.max(8, Math.round(top / (o.step || 0.9))), w1 = r() * 6, w2 = r() * 6;
  for (let k = 0; k <= nT; k++) { const t = k / nT; trunk.push(V(bend.x * t * t * H + Math.sin(t * 5 + w1) * o.wob * t, lerp(-0.6, top, t), bend.z * t * t * H + Math.sin(t * 4.3 + w2) * o.wob * t)); }
  const cTop = trunk[nT], y0 = H * o.clear, cc = V(cTop.x, (y0 + H) / 2 + (H - y0) * 0.02, cTop.z), hy = (H - y0) / 2;
  // foliage masses
  const lobes = [], ga = 2.39996; for (let k = 0; k < o.lobes; k++) { const t = (k + 0.5) / o.lobes, u = lerp(-0.75, 1, Math.pow(t, 0.9)), ring = Math.sqrt(Math.max(0, 1 - u * u * (u > 0 ? 1 : 0.55))), a = k * ga + r() * 0.8, q = R * ring * (0.62 + r() * 0.26); lobes.push({ c: V(cc.x + Math.cos(a) * q, cc.y + u * hy * 0.74 + (r() - 0.5) * hy * 0.18, cc.z + Math.sin(a) * q), r: R * o.lobeR * (0.75 + r() * 0.5) }); }
  const pts = []; for (const l of lobes) for (let k = 0; k < o.attract; k++) { const a = r() * 6.283, u = r() * 1.7 - 0.7, s = Math.sqrt(Math.max(0, 1 - u * u)), q = Math.cbrt(0.25 + 0.75 * r()) * l.r; pts.push(V(l.c.x + Math.cos(a) * s * q, l.c.y + u * q * 0.62, l.c.z + Math.sin(a) * s * q)); }
  const nodes = grow(trunk, pts, { step: o.step || 0.9, reach: o.reach || R * 0.8, kill: o.kill || 1.3, tip: o.tip || 0.03, trunkR: o.trunkR, from: o.from ?? o.clear * 0.8, up: o.up ?? 0.05 });
  const chs = chains(nodes), fins = o.fins || 0, finA = Array.from({ length: fins }, (_, k) => (k + (r() - 0.5) * 0.5) / fins * 6.283), finH = finA.map(() => 0.65 + r() * 0.7);
  // leaf sites: outer nodes
  const sites = []; nodes.forEach((n, i) => { if (n.trunk) return; const depth = n.kids.length === 0 ? 0 : n.r < (o.leafR || 0.075) ? 1 : 2; if (depth === 2) return; const pd = v1.copy(n.p).sub(nodes[n.parent].p).normalize().clone(); let L = lobes[0], bd = 1e9; for (const l of lobes) { const d = l.c.distanceTo(n.p) / l.r; if (d < bd) { bd = d; L = l; } } sites.push({ p: n.p, d: pd, L, tip: depth === 0 }); });
  const cards = []; const per = o.cardsPerSite;
  for (const s of sites) for (let k = 0; k < (s.tip ? per : Math.ceil(per * 0.6)); k++) {
    const off = V(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5).multiplyScalar((o.jit || 0.9)), p = s.p.clone().add(off);
    const out = p.clone().sub(s.L.c).divideScalar(s.L.r).setY((p.y - s.L.c.y) / (s.L.r * 0.62)), co = p.clone().sub(cc).divide(v2.set(R, hy, R));
    const cn = out.clone().multiplyScalar(0.62).addScaledVector(co, 0.55).add(v3.set(0, 0.30, 0)).normalize();
    const d = s.d.clone().multiplyScalar(0.5).add(out.clone().normalize().multiplyScalar(0.5)).add(V(r() - 0.5, r() * 0.5 - 0.35, r() - 0.5).multiplyScalar(1.3)).normalize();
    const f = cn.clone().add(V(r() - 0.5, r() * 0.5, r() - 0.5).multiplyScalar(1.0)); f.addScaledVector(d, -f.dot(d)).normalize();
    const e = clamp(co.length()), el = clamp(out.length()), under = clamp(0.62 + 0.55 * cn.y), ao = clamp(lerp(0.28, 1, e * e) * lerp(0.5, 1, el) * lerp(0.55, 1, under) * lerp(0.75, 1.05, clamp((p.y - y0) / (H - y0))), 0.12, 1);
    cards.push({ p, d, f, cn, ao, s: o.card * (0.75 + r() * 0.5), tint: r() * 0.93, ph: r(), cell: o.cells[r() < 0.6 ? 0 : o.cells.length - 1], droop: (o.droop ?? 0.25) * (0.5 + r()) });
  }
  // shuffle so reduced models take an even subset
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  const lianas = []; for (let k = 0; k < (o.lianas || 0); k++) { const s = sites[Math.floor(r() * sites.length)]; if (!s) break; const a = s.p.clone().lerp(cc, 0.3), e = V(a.x * (0.3 + r() * 0.5) + (r() - 0.5) * 2.5, r() < 0.55 ? -0.2 : y0 * (0.35 + r() * 0.5), a.z * (0.3 + r() * 0.5) + (r() - 0.5) * 2.5), P = [], ph = r() * 6; for (let j = 0; j <= 15; j++) { const t = j / 15, q = a.clone().lerp(e, t); const b = Math.sin(t * Math.PI); q.x += Math.sin(t * 7 + ph) * 0.42 * b + b * (r() - 0.5) * 0.2; q.z += Math.cos(t * 6 + ph) * 0.42 * b; q.y -= b * 1.6 * (e.y > 1 ? 1.6 : 0); P.push(q); } lianas.push({ P, r: 0.009 + r() * r() * 0.026, leafy: r() < 0.4 }); }
  const climbers = []; for (let k = 0; k < (o.climbers || 0); k++) { const a = r() * 6.283, h = 0.2 + r() * y0 * 0.7; climbers.push({ a, h, s: 1.0 + r() * 0.8, t: r() }); }
  const at = h => { const t = clamp((h + 0.6) / (top + 0.6)) * nT, i = Math.min(nT - 1, Math.floor(t)); return trunk[i].clone().lerp(trunk[i + 1], t - i); };
  const lods = [0, 1, 2].map(lod => {
    const m = new Mesher(), minR = [o.tip * 1.05 || 0.032, 0.085, 0.16][lod];
    for (const c of chs) {
      const isT = nodes[c[1] ?? c[0]].trunk && c[0] === 0; let P = c.map(i => nodes[i]); if (!isT && P[1].r < minR) continue; if (!isT) { const e = P.findIndex((n, i) => i > 1 && n.r < minR); if (e > 1) P = P.slice(0, e + 1); }
      let path = P.map(n => n.p), rad = P.map(n => n.r); if (!isT) rad[0] = Math.min(rad[0], rad[1] * 1.15);
      const keep = isT ? null : [1, 2, 3][lod]; if (keep > 1) { const f = path.map((_, i) => i % keep === 0 || i === path.length - 1); path = path.filter((_, i) => f[i]); rad = rad.filter((_, i) => f[i]); }
      if (isT) {
        const hs = lod === 0 ? [-0.6, 0, 0.3, 0.7, 1.2, 1.9, 2.8, 4, 5.5, 7.5] : lod === 1 ? [-0.6, 0.3, 1.2, 2.8, 5.5] : [-0.6, 1.5]; for (let h = (hs[hs.length - 1] + (lod === 2 ? 5 : 2.4)); h < top; h += lod === 0 ? 1.8 : lod === 1 ? 3 : 7) hs.push(h); hs.push(top);
        const h2 = hs.filter((h, i) => i === 0 || h > hs[i - 1] && h <= top); path = h2.map(at); rad = h2.map(h => { const t = clamp((h + 0.6) / (top + 0.6)) * nT, i = Math.min(nT - 1, Math.floor(t)); return lerp(P[Math.min(P.length - 1, i)].r, P[Math.min(P.length - 1, i + 1)].r, t - i) * (1 + 0.35 * Math.exp(-Math.max(0, h) / (o.trunkR * 2.2))); });
        const sides = fins ? [fins * 6, fins * 2, 6][lod] : [12, 7, 4][lod];
        const shape = fins && lod < 2 ? (a, k, rr, s) => { const h = Math.max(0, h2[k]); let b = 0; for (let j = 0; j < fins; j++) { let da = Math.abs(a - finA[j]); da = Math.min(da, 6.283 - da); const hh = o.finH * finH[j], q = Math.pow(clamp(1 - h / hh), 1.9) * o.finR * finH[j]; b = Math.max(b, q * Math.exp(-Math.pow(da / (lod ? 0.35 : 0.2), 2))); } return rr * (1 + 0.05 * Math.sin(a * 3 + h * 0.4) * (h > 0.1 ? 1 : 0)) + b; } : (a, k, rr) => rr * (1 + 0.06 * Math.sin(a * 3 + k) + 0.04 * Math.sin(a * 5 - k * 0.7));
        m.tube(path, rad, { layer: o.bark, sides, sway: 0, swayTop: 0, moss: o.moss ?? 0.5, shape, ao: 1 });
      } else m.tube(path, rad, { layer: o.bark, sides: lod === 0 ? (rad[0] > 0.12 ? 7 : rad[0] > 0.06 ? 5 : 3) : lod === 1 ? 4 : 3, ao: 0.75, sway: 0.15, swayTop: 0.7, moss: (o.moss ?? 0.5) * 0.7 });
    }
    if (lod < 2) for (const l of lianas) { m.tube(lod ? l.P.filter((_, i) => i % 3 === 0) : l.P, l.P.map(() => l.r).slice(0, lod ? 6 : 16), { layer: 0, sides: 3, ao: 0.8, moss: 0.6, sway: 0.3, swayTop: 0.1 }); if (l.leafy && !lod) for (let j = 0; j < 3; j++) { const a = l.P[2 + j * 2], b = l.P[4 + j * 2]; m.frond(a, b.clone().sub(a), a.distanceTo(b) * 1.2, 0.55, 'vine', { droop: 0, vee: 0.1, rows: 2, tint: 0.4, sway: 0.3, twist: j * 2, ao: 0.8 }); } }
    if (lod < 2) for (const c of climbers) { const b = at(c.h), rr = o.trunkR * 1.05 + (fins ? o.finR * 0.35 * Math.pow(clamp(1 - c.h / o.finH), 2) : 0), n = V(Math.cos(c.a), 0, Math.sin(c.a)); b.addScaledVector(n, rr + 0.06); if (lod && c.t < 0.6) continue; const tw = V(-n.z, 0, n.x), up = V(0, 1, 0).addScaledVector(tw, (c.t - 0.5) * 1.1).normalize(); if (c.t < 0.75) m.frond(b.addScaledVector(up, -c.s * 0.6), up, c.s * 1.3, 0.42 * c.s, 'vine', { cn: n, droop: 0, vee: -0.5, rows: 3, tint: c.t * 0.9, sway: 0, flutter: 0.25, ao: 0.85, side: tw.clone().negate(), narrow: false }); else for (let j = -1; j < 2; j++) m.frond(b, V(n.x + tw.x * j * 0.9, 0.7, n.z + tw.z * j * 0.9).normalize(), 0.5 + 0.2 * c.s, 0.17, 'fern', { ao: 0.8, sway: 0, tint: 0.4, phase: c.t, droop: 1.8, rows: 3 }); }
    const frac = [1, o.f1 || 0.50, o.f2 || 0.10][lod], n = Math.round(cards.length * frac), sc = [1, 1.20, 2.3][lod];
    for (let k = 0; k < n; k++) { const c = cards[k]; m.card(c.p, c.d, c.f, c.s * sc, c.s * sc, c.cell, { cn: c.cn, ao: c.ao, tint: c.tint, phase: c.ph, sway: 0.8, droop: c.droop, rows: 1, flat: lod > 0, fold: lod ? 0 : 0.35 }); }
    return m.done();
  });
  let maxR = R; for (const c of cards) maxR = Math.max(maxR, Math.hypot(c.p.x, c.p.z) + c.s * 0.8); let maxY = H; for (const c of cards) maxY = Math.max(maxY, c.p.y + c.s * 0.6);
  return { lods, height: maxY, radius: maxR, trunkR: o.trunkR * 1.1 };
}

export function palm(seed, o) {
  const r = mulberry(seed), H = o.height, la = r() * 6.283, P = [], n = 14; for (let k = 0; k <= n; k++) { const t = k / n; P.push(V(Math.cos(la) * o.lean * H * (t * t * 0.7 + 0.3 * Math.sin(t * 2)), lerp(-0.4, H, t), Math.sin(la) * o.lean * H * (t * t * 0.7 + 0.3 * Math.sin(t * 2)))); }
  const top = P[n], F = []; for (let k = 0; k < o.fronds; k++) { const t = k / (o.fronds - 1), a = k * 2.39996 + r() * 0.3, el = lerp(1.35, o.low, Math.pow(t, 0.85)) + (r() - 0.5) * 0.15; F.push({ a, el, L: o.len * lerp(0.72, 1, Math.min(1, t * 3)) * (0.9 + r() * 0.2), droop: lerp(0.5, 1.25, t) * o.droop, tw: (r() - 0.5) * 0.9, tint: t > 0.96 ? 0.98 : r() * 0.8, ph: r(), ao: lerp(1, 0.6, t) }); }
  const lods = [0, 1, 2].map(lod => {
    const m = new Mesher(), path = lod ? P.filter((_, i) => i % (lod + 1) === 0 || i === n) : P, rad = path.map(p => { const t = clamp(p.y / H); return lerp(o.r0, o.r1, Math.pow(t, 0.5)) * (1 + 0.55 * Math.exp(-Math.max(0, p.y) * 2.2)); });
    m.tube(path, rad, { layer: o.bark, sides: [12, 6, 4][lod], sway: 0, moss: 0.15, us: 0.8, vs: o.vs });
    if (o.shaft) m.tube([top.clone(), top.clone().add(V(0, o.shaft, 0))], [o.r1 * 1.5, o.r1 * 0.9], { layer: 3, sides: lod ? 4 : 9, sway: 0, vs: 40 });
    const c = top.clone().add(V(0, o.shaft || 0, 0));
    if (!lod && o.nuts) for (let k = 0; k < o.nuts; k++) { const a = r() * 6.283, q = 0.22 + r() * 0.2, s = 0.10 + r() * 0.04, p = c.clone().add(V(Math.cos(a) * q, -0.28 - r() * 0.38, Math.sin(a) * q)); m.tube([p.clone().add(V(0, s, 0)), p.clone().add(V(0, s * 0.6, 0)), p.clone(), p.clone().add(V(0, -s * 0.7, 0)), p.clone().add(V(0, -s * 1.15, 0))], [0.02, s * 0.75, s, s * 0.7, 0.01], { layer: 3, sides: 6, ao: 0.7, vs: 30 }); }
    F.forEach((f, i) => { if (lod === 2 && i % 2 && o.fronds > 12) return; const d = V(Math.cos(f.a) * Math.cos(f.el), Math.sin(f.el), Math.sin(f.a) * Math.cos(f.el)); m.frond(c.clone().addScaledVector(d, 0.08), d, f.L, f.L * o.wid * (lod === 2 ? 1.5 : 1), o.cell, { droop: f.droop, vee: o.vee, rows: [8, 5, 3][lod], tint: f.tint, sway: 1, phase: f.ph, twist: f.tw, ao: f.ao, narrow: lod === 2 }); });
    return m.done();
  });
  return { lods, height: H + (o.shaft || 0) + o.len * 0.75, radius: o.len * 0.95 + Math.abs(o.lean) * H, trunkR: o.r0 };
}

export function banana(seed) {
  const r = mulberry(seed), stems = []; for (let k = 0; k < 5; k++) { const a = k * 1.4 + r(), q = k ? 0.5 + r() * 0.9 : 0; stems.push({ x: Math.cos(a) * q, z: Math.sin(a) * q, h: (k ? 1.3 + r() * 1.7 : 3) , f: Array.from({ length: 8 }, (_, i) => ({ a: i * 2.4 + r(), el: lerp(1.35, 0.25, i / 7) + r() * 0.2, L: 1.5 + r() * 0.8, d: 0.9 + r() * 0.8, tw: (r() - 0.5) * 0.9, t: i === 7 ? 0.97 : r() * 0.7, ph: r() })) }); }
  const lods = [0, 1, 2].map(lod => { const m = new Mesher(); for (const s of stems) { const k = clamp(s.h / 3, 0.55, 1), top = V(s.x * 1.15, s.h, s.z * 1.15); m.tube([V(s.x, -0.2, s.z), V(s.x, 0.3, s.z), top], [0.15 * k, 0.13 * k, 0.06 * k], { layer: 3, sides: [9, 5, 3][lod], vs: 30, moss: 0.3 }); s.f.forEach((f, i) => { if (lod === 2 && i % 2) return; const d = V(Math.cos(f.a) * Math.cos(f.el), Math.sin(f.el), Math.sin(f.a) * Math.cos(f.el)); m.frond(top, d, f.L * (0.6 + 0.4 * k), 0.62 * k * (lod === 2 ? 1.5 : 1.15), 'banana', { droop: f.d, vee: 0.3, rows: [7, 4, 2][lod], tint: f.t, twist: f.tw, phase: f.ph, flutter: 0.35, ao: lerp(1, 0.7, i / 7), narrow: lod === 2 }); }); } return m.done(); });
  return { lods, height: 4.8, radius: 3.0, trunkR: 0.45 };
}

export function bamboo(seed, o) {
  const r = mulberry(seed), C = []; for (let k = 0; k < o.culms; k++) { const a = r() * 6.283, q = Math.sqrt(r()) * o.base, H = o.height * (0.65 + r() * 0.35), le = (0.10 + r() * 0.24) * (0.4 + q / o.base), P = []; for (let j = 0; j <= 9; j++) { const t = j / 9; P.push(V(Math.cos(a) * (q + le * H * t * t), H * (t - 0.20 * le * 3 * t * t * t) - 0.2, Math.sin(a) * (q + le * H * t * t))); } C.push({ P, r: 0.035 + r() * 0.025, H, a, n: Array.from({ length: Math.round(o.sprays) }, () => ({ t: 0.32 + 0.68 * Math.pow(r(), 0.75), a: a + (r() - 0.5) * 4.6, s: 0.9 + r() * 0.8, ph: r(), ti: r() * 0.9, e: r() * 0.7 - 0.35 })) }); }
  const lods = [0, 1, 2].map(lod => { const m = new Mesher(); C.forEach((c, i) => { if (lod === 2 && i % 3) return; const path = lod ? c.P.filter((_, j) => j % 3 === 0) : c.P; m.tube(path, path.map((_, j) => c.r * lerp(1, 0.35, j / (path.length - 1)) * (lod === 2 ? 1.6 : 1)), { layer: 3, sides: [6, 3, 3][lod], sway: 0, swayTop: 0.8, us: 0.4, vs: 1.5 });
    c.n.forEach((n, j) => { if (lod === 1 && j % 5 > 1 || lod === 2 && j % 5) return; const t = n.t * 9, k = Math.min(8, Math.floor(t)), p = c.P[k].clone().lerp(c.P[k + 1], t - k), d = V(Math.cos(n.a), n.e, Math.sin(n.a)).normalize(), f = V(0, 1, 0).addScaledVector(d, -d.y).normalize(), s = n.s * [1.15, 1.75, 2.3][lod]; m.card(p, d, f, s, s, 'bamboo', { cn: V(p.x * 0.25, 1.1, p.z * 0.25).normalize(), ao: clamp(0.4 + 0.6 * n.t), tint: n.ti, phase: n.ph, droop: 0.8, rows: lod ? 1 : 2, flat: lod > 0, sway: 1 }); }); }); return m.done(); });
  return { lods, height: o.height * 1.03, radius: o.height * 0.36 + o.base, trunkR: o.base * 0.8 };
}

// Low plants: rosettes and bushes. Two models, no impostor.
export function bush(seed, o) {
  const r = mulberry(seed), K = []; for (let k = 0; k < o.n; k++) { const a = k * 2.39996 + r() * 0.6, t = (k + 0.5) / o.n; K.push({ a, t, r1: r(), r2: r(), r3: r(), r4: r() }); }
  const lods = [0, 1].map(lod => { const m = new Mesher(); K.forEach((k, i) => { if (lod && i % (o.skip || 2)) return; const big = lod ? 1.35 : 1, c = V(Math.cos(k.a), 0, Math.sin(k.a));
    if (o.kind === 'fern') { const el = lerp(1.25, 0.35, k.t) + (k.r1 - 0.5) * 0.2, d = V(c.x * Math.cos(el), Math.sin(el), c.z * Math.cos(el)); m.frond(V(c.x * 0.05, 0, c.z * 0.05), d, o.size * (0.75 + 0.45 * k.r2), o.size * 0.27 * big, 'fern', { droop: 1.5, vee: 0.2, rows: lod ? 3 : 6, tint: k.r3 * 0.9, phase: k.r4, twist: (k.r1 - 0.5) * 0.6, sway: 0.5, ao: 0.9, narrow: !!lod }); }
    else if (o.kind === 'tuft') { const q = Math.sqrt(k.t) * o.spread, p = V(c.x * q, -0.05, c.z * q), y = k.r1 * 6.28, d = V(c.x * 0.22 * q, 1, c.z * 0.22 * q).normalize(), f = V(Math.cos(y), 0, Math.sin(y)); const s = o.size * (0.7 + 0.5 * k.r2); m.card(p, d, f, s, s * 0.85 * big, o.cell, { cn: V(c.x * 0.5, 1, c.z * 0.5).normalize(), ao: 1, tint: k.r3 * 0.93, phase: k.r4, sway: 1, flutter: 0.8, droop: 0.25, rows: lod ? 1 : 3, flat: lod > 0, fold: 0.2 }); }
    else { const u = Math.pow(k.t, 0.6), h = o.size * lerp(0.95, 0.12, u) * (0.8 + 0.35 * k.r1), q = o.spread * Math.sqrt(k.t) * 0.72, p = V(c.x * q, h * 0.55 + (o.lift || 0), c.z * q), out = V(c.x * lerp(0.15, 1, k.t), lerp(1.2, 0.35, k.t), c.z * lerp(0.15, 1, k.t)).normalize(), d = out.clone().add(V(k.r2 - 0.5, 0.25, k.r3 - 0.5).multiplyScalar(0.8)).normalize(), f = out.clone().add(V(0, 0.4, 0)); f.addScaledVector(d, -f.dot(d)).normalize(); if (!lod && i % 3 === 0) m.tube([V(c.x * 0.05, -0.05, c.z * 0.05), p], [0.014, 0.006].map(x => x * o.size), { layer: 1, sides: 3, ao: 0.6, sway: 0, swayTop: 0.4 }); const s = o.card * (0.8 + 0.4 * k.r4) * big; m.card(p, d, f, s, s, o.cell, { cn: out, ao: lerp(1, 0.55, k.t) , tint: k.r2 * 0.93, phase: k.r3, sway: 0.5, droop: 0.3, rows: 1, flat: lod > 0 }); }
  }); return m.done(); });
  return { lods, height: o.size * 1.2, radius: o.spread + o.size * 0.4, trunkR: 0 };
}
export function log(seed, o) {
  const r = mulberry(seed), P = []; for (let k = 0; k <= 7; k++) { const t = k / 7; P.push(V((t - 0.5) * o.len, o.r * 0.55 + Math.sin(t * 3 + seed) * 0.12, Math.sin(t * 2.4 + seed) * 0.35)); }
  const lods = [0, 1].map(lod => { const m = new Mesher(), q = lod ? P.filter((_, i) => i % 3 === 0 || i === 7) : P; m.tube(q, q.map((_, k) => o.r * lerp(1.1, 0.7, k / (q.length - 1))), { layer: 4, sides: lod ? 6 : 12, moss: 0.9, cap: true, shape: (a, k, rr) => rr * (1 + 0.07 * Math.sin(a * 3 + k * 1.3)), ao: 0.9 });
    const rr = mulberry(seed + 5); for (let k = 0; k < (lod ? 4 : 9); k++) { const t = rr(), a = V((t - 0.5) * o.len * 0.9, o.r * 1.3, (rr() - 0.5) * o.r * 1.6), an = rr() * 6.28; m.frond(a, V(Math.cos(an), 0.7, Math.sin(an)), 0.35 + rr() * 0.35, 0.14, 'fern', { droop: 1.6, rows: 3, tint: rr(), phase: rr(), sway: 0.1 }); } return m.done(); });
  return { lods, height: o.r * 2.2, radius: o.len / 2, trunkR: 0 };
}

// Every plant kind. tree: gets an impostor. d0, d1: full -> reduced -> impostor distances.
export function buildAll() {
  const rain = { bark: 0, cells: ['broadA', 'broadB'], cardsPerSite: 6, card: 1.75, lean: 0.10, wob: 0.35, flat: 0.55, step: 0.95, jit: 1.1, tip: 0.028 };
  const list = [
    { name: 'rainA', ...broadleaf(101, { ...rain, height: 33, radius: 8.6, trunkR: 0.62, clear: 0.56, lobes: 15, lobeR: 0.36, attract: 30, fins: 6, finR: 1.25, finH: 4.2, lianas: 7, climbers: 16, kill: 1.15 }), hue: [0.0, 1] },
    { name: 'rainB', ...broadleaf(202, { ...rain, cells: ['broadB', 'broadA'], height: 27, radius: 6.8, trunkR: 0.48, clear: 0.42, lobes: 15, lobeR: 0.38, attract: 28, fins: 5, finR: 0.9, finH: 3.0, lianas: 5, climbers: 13, kill: 1.0, flat: 0.7 }) },
    { name: 'rainC', ...broadleaf(303, { ...rain, cells: ['mango', 'broadB'], height: 17, radius: 5.2, trunkR: 0.26, clear: 0.30, lobes: 12, lobeR: 0.40, attract: 28, fins: 0, lianas: 2, climbers: 9, step: 0.8, kill: 0.9, card: 1.5, wob: 0.5 }) },
    { name: 'rainD', ...broadleaf(404, { ...rain, cells: ['broadA'], height: 22, radius: 4.0, trunkR: 0.24, clear: 0.55, lobes: 9, lobeR: 0.46, attract: 30, fins: 4, finR: 0.35, finH: 1.4, lianas: 2, climbers: 5, step: 0.75, kill: 0.85, card: 1.5 }) },
    { name: 'teakA', ...broadleaf(505, { bark: 1, moss: 0.15, cells: ['teak'], cardsPerSite: 6, card: 1.35, lean: 0.06, wob: 0.25, flat: 0.8, step: 0.85, jit: 0.9, tip: 0.028, height: 21, radius: 4.6, trunkR: 0.27, clear: 0.42, lobes: 11, lobeR: 0.38, attract: 26, kill: 0.9, up: 0.2, droop: 0.4 }) },
    { name: 'teakB', ...broadleaf(606, { bark: 1, moss: 0.1, cells: ['teak'], cardsPerSite: 6, card: 1.3, lean: 0.10, wob: 0.35, flat: 0.8, step: 0.8, jit: 0.9, tip: 0.028, height: 16, radius: 4.0, trunkR: 0.21, clear: 0.34, lobes: 10, lobeR: 0.40, attract: 26, kill: 0.9, up: 0.2, droop: 0.4 }) },
    { name: 'mango', ...broadleaf(707, { bark: 1, moss: 0.3, cells: ['mango'], cardsPerSite: 4, card: 1.25, lean: 0.08, wob: 0.35, flat: 0.8, step: 0.6, jit: 0.8, tip: 0.022, height: 11.5, radius: 5.4, trunkR: 0.36, clear: 0.20, lobes: 16, lobeR: 0.36, attract: 28, kill: 0.75, climbers: 2 }) },
    { name: 'jack', ...broadleaf(808, { bark: 1, moss: 0.4, cells: ['broadB'], cardsPerSite: 4, card: 1.2, lean: 0.05, wob: 0.25, flat: 0.9, step: 0.65, jit: 0.8, tip: 0.022, height: 13, radius: 4.2, trunkR: 0.30, clear: 0.20, lobes: 14, lobeR: 0.38, attract: 26, kill: 0.75, climbers: 3 }) },
    { name: 'shola', ...broadleaf(909, { bark: 0, moss: 0.95, cells: ['shola'], cardsPerSite: 4, card: 1.1, lean: 0.22, wob: 0.6, flat: 0.45, step: 0.5, jit: 0.6, tip: 0.02, height: 8, radius: 4.0, trunkR: 0.22, clear: 0.30, lobes: 14, lobeR: 0.36, attract: 26, kill: 0.62, droop: 0.1, climbers: 3 }) },
    { name: 'thicket', soft: true, ...broadleaf(414, { bark: 0, moss: 0.6, cells: ['broadB', 'mango'], cardsPerSite: 5, card: 1.25, lean: 0.1, wob: 0.3, flat: 0.8, step: 0.45, jit: 0.8, tip: 0.016, height: 5.2, radius: 2.6, trunkR: 0.07, clear: 0.02, lobes: 11, lobeR: 0.42, attract: 22, kill: 0.6, from: 0.1, climbers: 0 }) },
    { name: 'cocoA', ...palm(21, { height: 13.5, lean: 0.16, r0: 0.17, r1: 0.10, fronds: 34, len: 4.7, wid: 0.33, low: -0.75, droop: 0.95, vee: 0.4, bark: 2, cell: 'coconut', nuts: 12, vs: 2.0 }) },
    { name: 'cocoB', ...palm(34, { height: 10.0, lean: 0.24, r0: 0.18, r1: 0.11, fronds: 31, len: 4.5, wid: 0.34, low: -0.6, droop: 1.05, vee: 0.4, bark: 2, cell: 'coconut', nuts: 14, vs: 2.0 }) },
    { name: 'areca', ...palm(55, { height: 11.5, lean: 0.03, r0: 0.075, r1: 0.055, fronds: 10, len: 1.9, wid: 0.42, low: -0.15, droop: 1.0, vee: 0.3, bark: 2, cell: 'areca', shaft: 0.8, vs: 2.6 }) },
    { name: 'banana', ...banana(66) },
    { name: 'bamboo', ...bamboo(77, { culms: 34, height: 13, base: 1.1, sprays: 15 }) },
    { name: 'bambooB', ...bamboo(88, { culms: 22, height: 9.5, base: 0.8, sprays: 15 }) },
  ];
  for (const p of list) { p.tree = true; const k = p.height / 25; p.d0 = 20 + 20 * k; p.d1 = 62 + 62 * k; }
  const low = [
    { name: 'fern', ...bush(901, { kind: 'fern', n: 13, size: 0.95, spread: 0.6 }) }, { name: 'fernB', ...bush(902, { kind: 'fern', n: 9, size: 0.6, spread: 0.4 }) },
    { name: 'lantana', ...bush(911, { n: 26, size: 1.5, spread: 1.1, card: 0.8, cell: 'lantana' }) }, { name: 'tea', ...bush(921, { n: 30, size: 1.0, spread: 0.75, card: 0.55, cell: 'shola' }) },
    { name: 'sapling', ...bush(931, { n: 16, size: 2.6, spread: 1.0, card: 1.05, cell: 'broadA' }) }, { name: 'saplingB', ...bush(933, { n: 14, size: 1.7, spread: 0.8, card: 0.9, cell: 'mango' }) },
    { name: 'herb', ...bush(941, { kind: 'tuft', n: 6, size: 1.0, spread: 0.35, cell: 'herb', skip: 2 }) }, { name: 'egrass', ...bush(951, { kind: 'tuft', n: 12, size: 2.3, spread: 0.65, cell: 'egrass', skip: 2 }) },
    { name: 'log', ...log(3, { len: 7, r: 0.38 }) }, { name: 'logB', ...log(8, { len: 4.2, r: 0.24 }) },
  ];
  for (const p of low) { p.tree = false; const k = clamp(p.height, 0.7, 2.6); p.d0 = 9 + 6 * k; p.d1 = 34 + 17 * k; }
  return [...list, ...low];
}
