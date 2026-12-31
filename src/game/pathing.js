// Short-range A* for people on foot, used when the straight line is blocked by walls, fences or crates.
export function findPath(G, from, to, max = 4500) {
  const S = 1, blocked = new Map(), key = (i, j) => (i + 512) * 1024 + j + 512, W = p => ({ x: from.x + p[0] * S, z: from.z + p[1] * S });
  const bad = (i, j) => { const k = key(i, j); let b = blocked.get(k); if (b !== undefined) return b; const x = from.x + i * S, z = from.z + j * S, y = G.ground.heightAt(x, z, from.y + 2); b = G.ground.depthAt(x, z, y + 1) > 0.9; if (!b) G.colliders.query(x, z, 0.45, c => { if (b || c.y1 < y + 0.45 || c.y0 > y + 1.6) return; b = c.box ? Math.abs((x - c.x) * c.c - (z - c.z) * c.sn) < c.hx + 0.4 && Math.abs((x - c.x) * c.sn + (z - c.z) * c.c) < c.hz + 0.4 : Math.hypot(x - c.x, z - c.z) < c.r + 0.4; }); blocked.set(k, b); return b; };
  const gi = Math.round((to.x - from.x) / S), gj = Math.round((to.z - from.z) / S); if (Math.abs(gi) > 200 || Math.abs(gj) > 200) return null; const h = (i, j) => Math.hypot(i - gi, j - gj);
  // Binary heap ordered by estimated total cost.
  const heap = [], push = n => { let i = heap.push(n) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p].f <= heap[i].f) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].f < heap[c].f) c++; if (heap[i].f <= heap[c].f) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return t; };
  const best = new Map([[key(0, 0), 0]]); let near = { i: 0, j: 0, h: h(0, 0) }; push({ i: 0, j: 0, g: 0, f: near.h, p: null }); near.p = null;
  for (let n = 0; heap.length && n < max; n++) {
    const c = pop(); if (best.get(key(c.i, c.j)) < c.g) continue; const d = h(c.i, c.j); if (d < near.h) near = { ...c, h: d }; if (d < 1.5) break;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; const i = c.i + a, j = c.j + b; if (bad(i, j) || (a && b && (bad(c.i + a, c.j) || bad(c.i, c.j + b)))) continue; const g = c.g + (a && b ? 1.414 : 1), k = key(i, j); if (g >= (best.get(k) ?? 1e9)) continue; best.set(k, g); push({ i, j, g, f: g + h(i, j), p: c }); }
  }
  const out = []; for (let c = near; c; c = c.p) out.push(W([c.i, c.j])); out.reverse().shift(); return out.length ? out : null;
}
