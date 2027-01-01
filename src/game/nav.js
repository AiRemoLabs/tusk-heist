// Road graph: joins every road in layout.ROADS and finds routes along them.
export function createNav(layout) {
  const nodes = [], roads = [], B = layout.BRIDGE;
  // The sampled curve drifts sideways across the bridge; keep traffic on the middle of the deck.
  const centre = ([x, z]) => { const near = Math.abs(x - B.x) < 25 ? Math.max(0, Math.min(1, (B.length / 2 + 24 - Math.abs(z - B.z)) / 18)) : 0; return [x + (B.x - x) * near, z]; };
  for (const r of layout.ROADS) {
    const path = layout.samplePath(r.points, 6).map(centre), first = nodes.length;
    path.forEach(([x, z], i) => nodes.push({ x, z, road: r.id, trail: !!r.trail, width: r.width, kind: r.kind, links: i ? [first + i - 1] : [] }));
    for (let i = first; i < nodes.length - 1; i++) nodes[i].links.push(i + 1);
    roads.push([first, nodes.length - 1, r.id, r.join]);
  }
  const link = (i, id, reach = 14) => {
    let best = -1, bd = reach; nodes.forEach((n, j) => { if (n.road === id) return; const d = Math.hypot(n.x - nodes[i].x, n.z - nodes[i].z); if (d < bd) { bd = d; best = j; } });
    if (best >= 0) { nodes[i].links.push(best); nodes[best].links.push(i); }
  };
  for (const [a, b, id, join] of roads) { link(a, id, join); link(b, id); }
  // Village streets cross each other half way along.
  { const lanes = new Set(layout.ROADS.filter(r => r.lane).map(r => r.id)); nodes.forEach((n, i) => { if (lanes.has(n.road)) nodes.forEach((m, j) => { if (m.road !== n.road && Math.hypot(m.x - n.x, m.z - n.z) < 4.6 && !n.links.includes(j)) { n.links.push(j); if (!m.links.includes(i)) m.links.push(i); } }); }); }
  // Town streets, for the player's route only: each end joins every street or road that meets it.
  for (const r of layout.STREETS || []) { const first = nodes.length; layout.samplePath(r.points, 6).forEach(([x, z], i) => nodes.push({ x, z, road: r.id, trail: true, width: r.width, kind: r.kind, links: i ? [first + i - 1] : [] })); for (let i = first; i < nodes.length - 1; i++) nodes[i].links.push(i + 1); r.ends = [first, nodes.length - 1]; }
  for (const r of layout.STREETS || []) for (const i of r.ends) { const best = new Map(); nodes.forEach((n, j) => { if (n.road === r.id) return; const d = Math.hypot(n.x - nodes[i].x, n.z - nodes[i].z); if (d < 8 && d < (best.get(n.road)?.d ?? 9)) best.set(n.road, { d, j }); }); for (const { j } of best.values()) { if (!nodes[i].links.includes(j)) nodes[i].links.push(j); if (!nodes[j].links.includes(i)) nodes[j].links.push(i); } }
  const nearest = (x, z, tracks = false) => { let b = 0, bd = Infinity; nodes.forEach((n, i) => { if (n.trail && !tracks) return; const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };
  function route(from, to) {
    const s = nearest(from.x, from.z), e = nearest(to.x, to.z), D = new Float64Array(nodes.length).fill(Infinity), P = new Int32Array(nodes.length).fill(-1), open = new Set([s]);
    D[s] = 0;
    while (open.size) {
      let u = -1; for (const i of open) if (u < 0 || D[i] < D[u]) u = i;
      open.delete(u); if (u === e) break;
      for (const v of nodes[u].links) { if (nodes[v].trail) continue; const d = D[u] + Math.hypot(nodes[u].x - nodes[v].x, nodes[u].z - nodes[v].z); if (d < D[v]) { D[v] = d; P[v] = u; open.add(v); } }
    }
    const out = []; for (let i = e; i >= 0; i = P[i]) out.push({ x: nodes[i].x, z: nodes[i].z, width: nodes[i].width }); out.reverse();
    let len = 0; out.forEach((p, i) => { if (i) len += Math.hypot(p.x - out[i - 1].x, p.z - out[i - 1].z); p.s = len; });
    return out;
  }
  // The closest point of every stretch of road, track and street, nearest first.
  const points = (x, z) => {
    const out = [];
    nodes.forEach((n, i) => { const m = nodes[i + 1]; if (!m || m.road !== n.road) return; const dx = m.x - n.x, dz = m.z - n.z, t = Math.max(0, Math.min(1, ((x - n.x) * dx + (z - n.z) * dz) / (dx * dx + dz * dz || 1))), px = n.x + dx * t, pz = n.z + dz * t; out.push({ x: px, z: pz, h: Math.atan2(dx, dz), d: Math.hypot(px - x, pz - z), width: n.width }); });
    return out.sort((a, b) => a.d - b.d);
  };
  return { nodes, points, nearest: (x, z, tracks) => { const i = nearest(x, z, tracks), n = nodes[i], m = nodes[n.links[n.links.length - 1]] || n; return { x: n.x, z: n.z, h: Math.atan2(m.x - n.x, m.z - n.z), d: Math.hypot(n.x - x, n.z - z) }; }, route };
}
// Follows a route: returns the point `ahead` metres beyond the closest one. Keeps its own cursor.
export class Follower {
  constructor(path) { this.path = path; this.i = 0; }
  get length() { return this.path[this.path.length - 1].s; }
  update(x, z) {
    const p = this.path; let b = this.i, bd = Infinity;
    const back = this.off > 16 ? 10 : 2, ahead = this.off > 16 ? 36 : 14;
    for (let i = Math.max(0, this.i - back); i < Math.min(p.length, this.i + ahead); i++) { const d = (p[i].x - x) ** 2 + (p[i].z - z) ** 2; if (d < bd) { bd = d; b = i; } }
    this.i = b; this.off = Math.sqrt(bd); this.s = p[b].s; return this;
  }
  ahead(m) { const p = this.path; let i = this.i; while (i < p.length - 1 && p[i].s < this.s + m) i++; return p[i]; }
  // Sharpest bend in the next `m` metres, radians per metre.
  bend(m) {
    const p = this.path; let worst = 0;
    for (let i = this.i + 1; i < p.length - 2 && p[i].s < this.s + m; i++) {
      const a = Math.atan2(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z), b = Math.atan2(p[i + 2].x - p[i].x, p[i + 2].z - p[i].z);
      let d = Math.abs(b - a); if (d > Math.PI) d = 2 * Math.PI - d; worst = Math.max(worst, d / Math.max(4, (p[i + 2].s - p[i - 1].s) * 0.66));
    }
    return worst;
  }
  get done() { return this.i >= this.path.length - 2; }
}
