import { L } from './kit.js';
import { village, town, toWorld, PATHS, along } from './plan.js';
import { buildTown } from './town.js';
import { buildFarms } from './farms.js';
import { buildCamps } from './camps.js';
import { buildInfra } from './infra.js';
import { buildFx } from './fx.js';
import { buildHouse, buildCompoundWall, buildTemple, YARD } from './houses.js';

// soft-edged ground patch: rings of alpha. pts follow the terrain
export function patch(b, H, x, z, rx, rz, rot, layer, tint, a = 1, seg = 14, nr = 0) {
  const c = Math.cos(rot), s = Math.sin(rot), ts = .25, rings = nr ? Array.from({ length: nr + 1 }, (_, i) => i / nr) : [0, .55, .8, 1], i0 = b.nv; b.place(0, 0, 0); b.mat(layer, tint);
  for (let r = 0; r < rings.length; r++) for (let i = 0; i <= seg; i++) { const q = i / seg * 6.2832, k = rings[r], ex = Math.sign(Math.cos(q)) * Math.abs(Math.cos(q)) ** .7 * rx * k, ez = Math.sign(Math.sin(q)) * Math.abs(Math.sin(q)) ** .7 * rz * k, X = x + ex * c + ez * s, Z = z - ex * s + ez * c; b.ao = a * (r === rings.length - 1 ? 0 : r === rings.length - 2 ? .8 : 1); b.v(X, H(X, Z) + .03, Z, 0, 1, 0, X * ts, Z * ts); }
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < seg; i++) { const k = i0 + r * (seg + 1) + i; b.t(k, k + seg + 2, k + seg + 1); b.t(k, k + 1, k + seg + 2); } b.ao = 1;
}
// one-box stand-ins used beyond the detail distance
function farHouse(f, o, H) { f.place(o.x, H(o.x, o.z), o.z, o.rot); f.mat(L.PLASTER, 0xb0a48c, .8).shade(.7); f.box(0, 0, -.4, o.w * 2 - .5, 2.7, o.d * 2 - 1.6, 0, 'u'); const X = o.w + .7, Z = o.d + .7, r = o.kind === 'gable' || o.kind === 'small' ? X : X - Z * .92, y = 2.6, yr = y + Z * .74; f.mat(L.TILE, 0xdcae9a, .8); f.poly([[-X, y, Z], [X, y, Z], [r, yr, 0], [-r, yr, 0]], [1, 0, 0], [0, 1, 0]); f.poly([[X, y, -Z], [-X, y, -Z], [-r, yr, 0], [r, yr, 0]], [1, 0, 0], [0, 1, 0]); f.poly([[X, y, Z], [X, y, -Z], [r, yr, 0]], [0, 0, 1], [0, 1, 0]); f.poly([[-X, y, -Z], [-X, y, Z], [-r, yr, 0]], [0, 0, 1], [0, 1, 0]); }
function areaVillage(X) {
  const { Builder, H, add } = X, groups = new Map(), dec = new Builder('village-ground', 3);
  const key = o => o.type === 'temple' ? 'T' : Math.floor((o.x + 480) / 56) * 10 + Math.floor((o.z - 290) / 56); // blocks of 56 m, each drawn in full only when near
  for (const o of village) { if (o.type === 'parking') continue; const k = key(o); if (!groups.has(k)) groups.set(k, new Builder('village' + k, 50 + k)); const b = groups.get(k); X.y0 = Math.min(H(o.x, o.z), ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => { const p = toWorld(o, a * o.hx * .7, c * o.hz * .7); return H(p.x, p.z) + .15; }));
    if (o.type === 'house') { buildHouse(b, o, X); const p = toWorld(o, 0, 1.6); patch(dec, H, p.x, p.z, o.hx + 2.4, o.hz + 3.2, o.rot, L.DUST, 0xffffff); }
    else if (o.type === 'cwall') buildCompoundWall(b, o, X); else if (o.type === 'temple') { buildTemple(b, o, X); patch(dec, H, o.x, o.z, o.hx + 3, o.hz + 5, o.rot, L.DUST, 0xf0e0d0); } else { YARD[o.type]?.(b, o, X); patch(dec, H, o.x, o.z, o.hx + 1.8, o.hz + 1.8, o.rot, L.DUST, 0xffffff, .9); } }
  for (const [k, b] of groups) { const f = new Builder('village-far' + k, 3); for (const o of village) if (o.type === 'house' && key(o) === k) farHouse(f, o, H); add(b, k === 'T' ? { dist: 450 } : { dist: 105, far: f, shadeDist: 26 }); } add(dec, { decal: true, dist: 350 });
}
export const areas = { village: areaVillage, farms: buildFarms, town: buildTown, camps: buildCamps, infra: buildInfra, fx: buildFx };
