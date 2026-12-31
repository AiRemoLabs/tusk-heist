// Static 2D colliders in a spatial hash: circles (trees, posts) and oriented boxes (buildings).
// Each has a vertical range [y0, y1] so bullets can pass over.
const CELL = 16;
export class Colliders {
  constructor() { this.grid = new Map(); this.stamp = 0; }
  _add(c, r) {
    c.s = 0;
    for (let i = Math.floor((c.x - r) / CELL); i <= Math.floor((c.x + r) / CELL); i++)
      for (let j = Math.floor((c.z - r) / CELL); j <= Math.floor((c.z + r) / CELL); j++) {
        const k = (i + 4096) * 8192 + j + 4096; let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(c);
      }
    return c;
  }
  addCircle(x, z, r, y0 = -1e3, y1 = 1e3, tag = '') { return this._add({ x, z, r, y0, y1, tag, box: false, off: false }, r); }
  // hx, hz half extents; rot = rotation.y of the object
  addBox(x, z, hx, hz, rot = 0, y0 = -1e3, y1 = 1e3, tag = '') { return this._add({ x, z, hx, hz, c: Math.cos(rot), sn: Math.sin(rot), y0, y1, tag, box: true, off: false }, Math.hypot(hx, hz)); }
  query(x, z, r, fn) {
    const st = ++this.stamp;
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const a = this.grid.get((i + 4096) * 8192 + j + 4096); if (!a) continue;
        for (const c of a) if (c.s !== st && !c.off) { c.s = st; fn(c); }
      }
  }
  // Pushes the circle at p{x,z} out of everything. Returns the strongest hit {nx,nz,depth,c} or null.
  resolve(p, r, y = 0, h = 1.8, skip = null) {
    let hit = null;
    this.query(p.x, p.z, r, c => {
      if (skip?.(c) || y > c.y1 || y + h < c.y0) return;
      let nx, nz, depth;
      if (!c.box) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz) || 1e-4; depth = r + c.r - d; nx = dx / d; nz = dz / d; }
      else {
        const dx = p.x - c.x, dz = p.z - c.z, lx = dx * c.c - dz * c.sn, lz = dx * c.sn + dz * c.c;
        const qx = Math.max(-c.hx, Math.min(c.hx, lx)), qz = Math.max(-c.hz, Math.min(c.hz, lz));
        let ex = lx - qx, ez = lz - qz; const d = Math.hypot(ex, ez);
        if (d > 1e-5) { depth = r - d; ex /= d; ez /= d; }
        else { const ax = c.hx - Math.abs(lx), az = c.hz - Math.abs(lz); if (ax < az) { ex = Math.sign(lx) || 1; ez = 0; depth = ax + r; } else { ex = 0; ez = Math.sign(lz) || 1; depth = az + r; } }
        nx = ex * c.c + ez * c.sn; nz = -ex * c.sn + ez * c.c;
      }
      if (depth > 0) { p.x += nx * depth; p.z += nz * depth; if (!hit || depth > hit.depth) hit = { nx, nz, depth, c }; }
    });
    return hit;
  }
  // Ray from o{x,y,z} along unit d{x,y,z}; returns distance to the first collider, or max.
  raycast(o, d, max = 200) {
    let best = max; const st = ++this.stamp, hl = Math.hypot(d.x, d.z) || 1e-6, step = CELL * 0.5 / hl;
    const test = c => {
      const ox = o.x - c.x, oz = o.z - c.z; let t = Infinity;
      if (!c.box) { const a = d.x * d.x + d.z * d.z, b = ox * d.x + oz * d.z, q = b * b - a * (ox * ox + oz * oz - c.r * c.r); if (q >= 0 && a > 0) t = (-b - Math.sqrt(q)) / a; }
      else {
        const lx = ox * c.c - oz * c.sn, lz = ox * c.sn + oz * c.c, dx = d.x * c.c - d.z * c.sn || 1e-9, dz = d.x * c.sn + d.z * c.c || 1e-9;
        const a = (-c.hx - lx) / dx, b = (c.hx - lx) / dx, e = (-c.hz - lz) / dz, f = (c.hz - lz) / dz;
        const t0 = Math.max(Math.min(a, b), Math.min(e, f)), t1 = Math.min(Math.max(a, b), Math.max(e, f)); if (t1 >= t0) t = t0;
      }
      if (t > 0 && t < best) { const y = o.y + d.y * t; if (y >= c.y0 && y <= c.y1) best = t; }
    };
    for (let s = 0; s < best + step; s += step) {
      const i = Math.floor((o.x + d.x * s) / CELL), j = Math.floor((o.z + d.z * s) / CELL);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = this.grid.get((i + a + 4096) * 8192 + j + b + 4096); if (l) for (const c of l) if (c.s !== st && !c.off) { c.s = st; test(c); } }
    }
    return best;
  }
}
