// Ground queries that know about the bridge deck, water depth and line of sight.
export function createGround(ctx) {
  const { terrain, layout, colliders } = ctx, B = layout.BRIDGE, W = layout.WATER_LEVEL;
  const hw = B.width / 2, hl = B.length / 2 + 1.5;
  const overDeck = (x, z) => Math.abs(x - B.x) <= hw && Math.abs(z - B.z) <= hl;
  // The deck only counts for things already near or above it, so the river below stays reachable.
  const onDeck = (x, z, y) => overDeck(x, z) && y > B.y - 1.3;
  const g = {
    overDeck, onDeck,
    heightAt(x, z, y = 1e9) { const h = terrain.heightAt(x, z); return onDeck(x, z, y) ? Math.max(h, B.y) : h; },
    normalAt(x, z, y, out) {
      if (onDeck(x, z, y) && terrain.heightAt(x, z) < B.y) return out.set(0, 1, 0);
      const e = 0.5, hx = terrain.heightAt(x - e, z) - terrain.heightAt(x + e, z), hz = terrain.heightAt(x, z - e) - terrain.heightAt(x, z + e);
      return out.set(hx, 2 * e, hz).normalize();
    },
    surfaceAt(x, z, y = 1e9) { return onDeck(x, z, y) ? 'tar' : terrain.surfaceAt(x, z); },
    depthAt(x, z, y = 1e9) { return onDeck(x, z, y) ? 0 : Math.max(0, W - terrain.heightAt(x, z)); },
    slopeAt(x, z) { const e = 1.5, h = terrain.heightAt; return Math.hypot(h(x + e, z) - h(x - e, z), h(x, z + e) - h(x, z - e)) / (2 * e); },
    // Distance along a ray to the terrain, or max.
    rayTerrain(o, d, max) {
      let prev = 0, step = 1.5;
      for (let t = step; t <= max; t += step, step = Math.min(6, step * 1.06)) {
        const y = o.y + d.y * t;
        if (y < g.heightAt(o.x + d.x * t, o.z + d.z * t, y + 0.6)) {
          let a = prev, b = t;
          for (let i = 0; i < 6; i++) { const m = (a + b) / 2, yy = o.y + d.y * m; if (yy < g.heightAt(o.x + d.x * m, o.z + d.z * m, yy + 0.6)) b = m; else a = m; }
          return b;
        }
        if (y > 400) break;
        prev = t;
      }
      return max;
    },
    clear(a, b) {
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz); if (L < 0.5) return true;
      const d = { x: dx / L, y: dy / L, z: dz / L };
      return colliders.raycast(a, d, L) >= L - 0.05 && g.rayTerrain(a, d, L) >= L - 0.05;
    },
    // Moves a point out of walls and off steep or flooded ground, for spawning.
    free(x, z, r = 0.6) {
      for (let k = 0; k < 40; k++) {
        const a = k * 2.4, s = k * 0.55, p = { x: x + Math.cos(a) * s, z: z + Math.sin(a) * s }, y = g.heightAt(p.x, p.z);
        if (!colliders.resolve({ ...p }, r, y + 0.3, 1.5) && g.depthAt(p.x, p.z) < 0.5) return p;
      }
      return { x, z };
    },
  };
  return g;
}
