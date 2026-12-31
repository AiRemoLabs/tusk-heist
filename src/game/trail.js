// Finds the easiest way from the player to the current goal over the real terrain: roads and the bridge first, then
// gentle ground, going round cliffs, deep water and buildings. Walking and driving get their own routes.
// The search spreads out from the goal a little each frame, and stops as soon as it has reached the player.
const N = 256, C = 8, HALF = 1024, CELLS = N * N, STEPS = [[1, 0], [0, 1], [1, 1], [1, -1], [2, 1], [1, 2], [2, -1], [1, -2]].flatMap(([a, b]) => [[a, b], [-a, -b]]);
const MODES = { foot: { road: 0.8, wild: 1.15, soft: 0.4, steep: 0.95, down: 5 }, vehicle: { road: 0.5, wild: 1.6, soft: 0.2, steep: 0.45, down: 15 } };
export function createTrail(G) {
  const { nodes } = G.nav, total = CELLS + nodes.length, solid = new Int8Array(CELLS).fill(-1), near = new Map();
  const X = i => i < CELLS ? (i % N + 0.5) * C - HALF : nodes[i - CELLS].x, Z = i => i < CELLS ? (Math.floor(i / N) + 0.5) * C - HALF : nodes[i - CELLS].z;
  const cell = (x, z) => { const f = v => Math.max(0, Math.min(N - 1, Math.floor((v + HALF) / C))); return f(z) * N + f(x); };
  const around = i => { const x = i % N, z = Math.floor(i / N), out = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (x + a >= 0 && x + a < N && z + b >= 0 && z + b < N) out.push((z + b) * N + x + a); return out; };
  // Each road point joins the cells around it, so a route can leave or join the road anywhere.
  nodes.forEach((n, k) => { for (const c of around(cell(n.x, n.z))) { if (!near.has(c)) near.set(c, []); near.get(c).push(CELLS + k); } });
  const isSolid = i => { if (solid[i] >= 0) return solid[i]; let s = 0; const x = X(i), z = Z(i), y = G.ground.heightAt(x, z); G.colliders.query(x, z, 3, c => { if (s || c.y1 < y + 0.6 || c.y0 > y + 1.6) return; if (c.box ? Math.max(c.hx, c.hz) > 1.2 && Math.abs((x - c.x) * c.c - (z - c.z) * c.sn) < c.hx + 1.5 && Math.abs((x - c.x) * c.sn + (z - c.z) * c.c) < c.hz + 1.5 : c.r > 1.2 && Math.hypot(x - c.x, z - c.z) < c.r + 1.5) s = 1; }); return solid[i] = s; };
  // Cost of travelling from a to b. Nothing is forbidden, only very expensive, so there is always a route.
  // Steep ground counts in every direction, because people slide and vehicles tip when crossing it; going down is easier than up.
  function ground(ax, az, bx, bz, m) {
    const len = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.ceil(len / 3)), H = G.ground.heightAt; let h = H(ax, az), sum = 0;
    for (let i = 1; i <= k; i++) {
      const x = ax + (bx - ax) * i / k, z = az + (bz - az) * i / k, n = H(x, z), g = (n - h) * k / Math.max(len, 0.1), tilt = Math.hypot(H(x + 1, z) - n, H(x, z + 1) - n); h = n;
      let c = m.wild + (Math.abs(g) / m.soft) ** 2; if (tilt > m.steep || Math.abs(g) > m.steep) c += g < -0.6 * tilt ? m.down : 40; if (n < -0.8) c += 30; else if (n < -0.05) c += 2; sum += c;
    }
    return len * sum / k;
  }
  const cost = (a, b, m) => { const ax = X(a), az = Z(a), bx = X(b), bz = Z(b); if (a >= CELLS && b >= CELLS) return Math.hypot(bx - ax, bz - az) * m.road; return ground(ax, az, bx, bz, m) * (b < CELLS && isSolid(b) || a < CELLS && isSolid(a) ? 10 : 1); };
  function field(x, z, kind) {
    const D = new Float32Array(total).fill(Infinity), P = new Int32Array(total).fill(-1), done = new Uint8Array(total), hi = [], hd = [], m = MODES[kind];
    const push = (i, d) => { let k = hi.length; hi.push(i); hd.push(d); while (k) { const p = (k - 1) >> 1; if (hd[p] <= d) break; hi[k] = hi[p]; hd[k] = hd[p]; k = p; } hi[k] = i; hd[k] = d; };
    const pop = () => { const top = hi[0], i = hi.pop(), d = hd.pop(), n = hi.length; if (n) { let k = 0; for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && hd[c + 1] < hd[c]) c++; if (hd[c] >= d) break; hi[k] = hi[c]; hd[k] = hd[c]; k = c; } hi[k] = i; hd[k] = d; } return top; };
    const relax = (u, v) => { if (done[v]) return; const d = D[u] + cost(v, u, m); if (d < D[v]) { D[v] = d; P[v] = u; push(v, d); } };
    const s = cell(x, z); D[s] = 0; push(s, 0);
    return { x, z, kind, D, P, done,
      run(goal, ms) {
        const end = performance.now() + ms; let n = 0;
        while (!done[goal] && hi.length) {
          const u = pop(); if (done[u]) continue; done[u] = 1;
          if (u < CELLS) { const cx = u % N, cz = Math.floor(u / N); for (const [a, b] of STEPS) if (cx + a >= 0 && cx + a < N && cz + b >= 0 && cz + b < N) relax(u, (cz + b) * N + cx + a); for (const r of near.get(u) || []) relax(u, r); }
          else { const q = nodes[u - CELLS]; for (const l of q.links) relax(u, CELLS + l); for (const c of around(cell(q.x, q.z))) relax(u, c); }
          if (!(++n & 15) && performance.now() > end) break;
        }
        return !!done[goal];
      } };
  }
  function trace(f, from, to) {
    let start = cell(from.x, from.z), best = Infinity; for (const i of [...around(start), ...(near.get(start) || [])]) { if (!f.done[i]) continue; const d = f.D[i] + ground(from.x, from.z, X(i), Z(i), MODES[f.kind]); if (d < best) { best = d; start = i; } }
    let pts = [{ x: from.x, z: from.z }]; for (let i = start; i >= 0; i = f.P[i]) pts.push({ x: X(i), z: Z(i), road: i >= CELLS }); pts.push({ x: to.x, z: to.z });
    // Off the road, round off the corners left by the grid.
    for (let r = 0; r < 2; r++) pts = pts.map((p, i) => !i || i === pts.length - 1 || p.road ? p : { x: (pts[i - 1].x + 2 * p.x + pts[i + 1].x) / 4, z: (pts[i - 1].z + 2 * p.z + pts[i + 1].z) / 4 });
    let s = 0; pts.forEach((p, i) => { if (i) s += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); p.s = s; }); return pts;
  }
  let ready = {}, work = null, wait = 0, shown = null;
  return {
    clear() { ready = {}; work = null; shown = null; wait = 0; },
    // Returns the route to draw, or null when there is no goal or it is already close.
    update(dt, from, to, driving, ms = 2) {
      if (!to) { if (shown || work) this.clear(); return null; } if (Math.hypot(to.x - from.x, to.z - from.z) < Math.max(14, Math.min(to.r || 0, 60))) return shown = null;
      const kind = driving ? 'vehicle' : 'foot', off = f => Math.hypot(f.x - to.x, f.z - to.z), goal = cell(from.x, from.z); wait -= dt;
      let f = ready[kind]; if (f && off(f) > 150) { ready = {}; f = shown = null; }
      if (work && (work.kind !== kind || off(work) > 150)) work = null;
      if (!work && (!f || off(f) > 20)) work = field(to.x, to.z, kind);
      if (work) { if (work.run(goal, ms)) { f = ready[kind] = work; work = null; wait = 0; } } else if (!f.run(goal, ms)) return shown;
      if (f && f.done[goal] && wait <= 0) { wait = 0.4; shown = trace(f, from, to); }
      return shown;
    },
  };
}
