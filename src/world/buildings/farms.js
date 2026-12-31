import { L, bulb } from './kit.js';
import { FARM, toWorld, at } from './plan.js';
import { buildCrops } from './crops.js';
export function buildFarms(X) {
  const { Builder, H, add, colliders } = X, b = new Builder('farm', 21), R = b.R, dec = new Builder('farm-ground', 23);
  // tracks between the plots: hides the furrows painted into the terrain
  { const s = 1.5, nx = 56, nz = 48, i0 = dec.nv, inPlot = (x, z) => FARM.plots.some(p => Math.abs(x - p.lx) < p.hx - .2 && Math.abs(z - p.lz) < p.hz - .2); dec.place(0, 0, 0).mat(L.MUD, 0xd8c8a8);
    for (let j = 0; j <= 2 * nz; j++) for (let i = 0; i <= 2 * nx; i++) { const x = (i - nx) * s, z = (j - nz) * s, w = toWorld(FARM, x, z), e = Math.min(nx * s - Math.abs(x), nz * s - Math.abs(z)); dec.ao = Math.min(1, e / 9); dec.v(w.x, H(w.x, w.z) + .03, w.z, 0, 1, 0, w.x * .5, w.z * .5); }
    for (let j = 0; j < 2 * nz; j++) for (let i = 0; i < 2 * nx; i++) { const x = (i + .5 - nx) * s, z = (j + .5 - nz) * s; if ([[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, b]) => inPlot(x + a * s / 2, z + b * s / 2))) continue; const k = i0 + j * (2 * nx + 1) + i, q = k + 2 * nx + 1; dec.t(k, q, q + 1); dec.t(k, q + 1, k + 1); } }
  add(dec, { decal: true, dist: 500 });
  for (const p of FARM.plots) {
    let hi = -1e9; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const w = toWorld(p, p.hx * i / 3, p.hz * j / 3); hi = Math.max(hi, H(w.x, w.z)); }
    p.y = hi + .06; if (p.kind === 'paddy') X.pave(p.x, p.z, p.hx, p.hz, p.rot); b.place(p.x, p.y, p.z, p.rot);
    if (p.kind === 'paddy') { b.mat(L.WATER, 0xffffff); b.sheet((u, v) => [(u - .5) * 2 * p.hx, 0, (.5 - v) * 2 * p.hz], 2, 2, p.hx * 2, p.hz * 2, false); b.mat(L.MUD, 0xc0b0a0); for (let i = 0; i < 7; i++) b.ball((R() * 2 - 1) * p.hx, -.035, (R() * 2 - 1) * p.hz, .3 + R() * .7, .05 + R() * .03, .25 + R() * .5, 7, 4); }
    else { b.mat(L.DUST, 0xd8c0b0); const n = Math.round(p.hz * 2 / 1.25); for (let i = 0; i < n; i++) { const z = -p.hz + (i + .5) * p.hz * 2 / n; b.sheet((u, v) => { const x = (u - .5) * 2 * p.hx, zz = z + (.5 - v) * 1.25, w = toWorld(p, x, zz); return [x, H(w.x, w.z) - p.y + .05 + Math.sin(v * Math.PI) * .13 + Math.sin(u * 60 + i) * .012, zz]; }, 14, 4, p.hx * 2, 1.25, false); } }
    // bunds: rounded mud banks, a little uneven
    const bund = (x0, z0, x1, z1) => { const l = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / l, dz = (z1 - z0) / l, k = R() * 9; b.mat(L.MUD, 0xffffff, 0); b.sheet((u, v) => { const s = (v - .5) * 2, h = Math.max(0, 1 - s ** 4) * (.28 + Math.sin(u * l * .45 + k) * .04) - .14, w = s * .52 + Math.sin(u * l * .7 + k) * .06; return [x0 + dx * u * l + dz * w, h, z0 + dz * u * l - dx * w]; }, Math.round(l / 1.6), 6, l, 1.2, false); };
    const a = p.hx + .05, c = p.hz + .05; bund(-a, -c, a, -c); bund(a, -c, a, c); bund(a, c, -a, c); bund(-a, c, -a, -c);
  }
  // watch hut on stilts
  const h = at(FARM, 26.3, 12.6, .3), y = H(h.x, h.z), th = 3.1; b.place(h.x, y, h.z, h.rot);
  for (const i of [-1, 1]) for (const j of [-1, 1]) { b.mat(L.BAMBOO); b.rod([i * 1.35, -.3, j * 1.15], [i * 1.1, th + 1.9, j * .95], .07, .055, 7); b.rod([i * 1.3, .5, j * 1.1], [-i * 1.15, th - .2, j * 1.0], .035, .035, 6); }
  b.mat(L.PLANK, 0xc0a888, .2); for (let i = 0; i < 12; i++) b.box(-1.3 + i * .236, th, 0, .21, .05, 2.5 + (i % 3) * .06, .008);
  b.mat(L.BAMBOO); for (const s of [-1, 1]) { b.rod([-1.4, th - .06, s * 1.0], [1.4, th - .06, s * 1.0], .05, .05, 6); b.rod([-1.15, th + .8, s * .98], [1.15, th + .8, s * .98], .03, .03, 6); b.rod([s * .27, -.1, 1.46], [s * .27, th + .5, 1.1], .03, .03, 6); } for (let i = 0; i < 9; i++) b.rod([-.25, .15 + i * .36, 1.42 - i * .035], [.25, .15 + i * .36, 1.42 - i * .035], .02, .02, 5);
  b.mat(L.THATCH, 0xffffff, .2); for (const s of [0, 1]) { b.push().ry(s * Math.PI); b.sheet((u, v) => [(u - .5) * 3.7 + Math.sin(v * 9) * .03, th + 1.55 + v * 1.25 + Math.sin(u * 23) * .025, 1.65 * (1 - v)], 14, 6, 3.7, 2.1); b.pop(); } b.mat(L.THATCH, 0xb0a080); b.push().move(0, 0, -.96); b.wall(-1.15, 1.15, th + .05, th + 1.6); b.ry(Math.PI); b.wall(-1.15, 1.15, th + .05, th + 1.6); b.pop(); b.mat(L.CLOTH, 0x8a3a2a); b.box(-.4, th + .05, -.2, 1.3, .08, .7, .03); bulb(b, .6, th + 1.7, .4, X.lights, 1.2); colliders.addBox(h.x, h.z, 1.3, 1.15, h.rot, y - 1, y + 4.6, 'building');
  // scarecrow
  const sc = at(FARM, -30, 6), sy = H(sc.x, sc.z); b.place(sc.x, sy, sc.z, .4); b.mat(L.BAMBOO); b.rod([0, 0, 0], [0, 1.9, 0], .03, .025, 6); b.rod([-.8, 1.42, 0], [.8, 1.48, 0], .025, .025, 6); b.mat(L.CLOTH, 0x9a4a3a, .3); b.sheet((u, v) => { const a = u * 6.283, r = .17 + v * .12; return [Math.cos(a) * r, 1.5 - v * .85, -Math.sin(a) * r * .6]; }, 10, 4, 1, .8); for (const s of [-1, 1]) b.rod([s * .15, 1.45, 0], [s * .72, 1.44, 0], .09, .11, 7); b.mat(L.JUTE); b.ball(0, 1.72, 0, .14, .17, .14, 9, 7); b.mat(L.STRAW); b.lathe(0, 0, [[.32, 1.8], [.12, 1.86], [.1, 2.0], [.001, 2.02]], 12);
  // fence round the farm: posts and wire, smashed where the herd came through
  const E = [[-75, -64], [77, -64], [77, 60], [-75, 60]], gap = (x, z) => (Math.abs(x - 77) < 6 && z > -40 && z < -20) || (z < -58 && x > 8 && x < 20) || (z > 57 && x > -20 && x < -8), F = new Builder('fence', 22);
  for (let e = 0; e < 4; e++) {
    const [x0, z0] = E[e], [x1, z1] = E[(e + 1) % 4], n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 2.8); let prev = null;
    for (let i = 0; i <= n; i++) {
      const lx = x0 + (x1 - x0) * i / n, lz = z0 + (z1 - z0) * i / n, w = toWorld(FARM, lx, lz), yy = H(w.x, w.z), br = gap(lx, lz); F.place(w.x, yy, w.z, FARM.rot + R() * .4); F.mat(i % 4 ? L.TIMBER : L.CONCRETE, i % 4 ? 0xb8a090 : 0xffffff, .8);
      F.push().rx(br ? .9 + R() * .5 : (R() - .5) * .12).rz((R() - .5) * .15); i % 4 ? F.rod([0, -.4, 0], [0, br ? .7 + R() * .5 : 1.45, 0], .055, .045, 6) : F.box(0, -.4, 0, .1, 1.95, .1); F.pop(); F.place(0, 0, 0).mat(L.STEEL, 0xb0a090);
      const run = (m, f) => { const pts = []; for (let k = 0; k <= m; k++) { const t = k / m, o = f(t, k); pts.push([prev.x + (w.x - prev.x) * t + o[0], prev.y + (yy - prev.y) * t + o[1], prev.z + (w.z - prev.z) * t + o[2]]); } F.path(pts, .006, 3); };
      if (prev && !br && !prev.br) for (const q of [.45, .85, 1.25]) run(4, t => [0, q - Math.sin(t * Math.PI) * .05, 0]); else if (prev && br) run(8, (t, k) => [Math.sin(k * 2) * .25, .08 + Math.abs(Math.sin(k * 1.7)) * .2, Math.cos(k * 2.3) * .3]);
      if (!br) colliders.addCircle(w.x, w.z, .1, yy - 1, yy + 1.4, 'fence'); prev = { x: w.x, y: yy, z: w.z, br };
    }
  }
  add(b, { dist: 600 }); add(F, { dist: 160 }); buildCrops(X);
}
