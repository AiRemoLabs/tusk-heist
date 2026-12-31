// Pure 2D site plan for every settlement: no three.js, no terrain. Deterministic, so spawns never move.
import { PLACES, ROADS, STREETS, TOWN_GRID, BRIDGE, villageAt, samplePath, nearestOnPath, rng } from '../../core/layout.js';

export const PATHS = Object.fromEntries(ROADS.map(r => [r.id, { ...r, path: samplePath(r.points, 2) }]));
export const roadDist = (x, z) => { let m = 1e9; for (const k in PATHS) { const r = PATHS[k]; m = Math.min(m, nearestOnPath(r.path, x, z).d - r.width / 2); } return m; };
// local (lx,lz) of an object at (x,z,rot) -> world
export const toWorld = (o, lx, lz) => { const c = Math.cos(o.rot), s = Math.sin(o.rot); return { x: o.x + lx * c + lz * s, z: o.z - lx * s + lz * c }; };
export const at = (o, lx, lz, r = 0) => ({ ...toWorld(o, lx, lz), rot: o.rot + r });
const face = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);

function corners(o, m = 0) { return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => toWorld(o, a * (o.hx + m), b * (o.hz + m))); }
export function overlaps(a, b, m = 0) {
  if (Math.hypot(a.x - b.x, a.z - b.z) > Math.hypot(a.hx, a.hz) + Math.hypot(b.hx, b.hz) + m * 2) return false;
  const A = corners(a, m), B = corners(b, 0);
  for (const o of [a, b]) for (const ang of [o.rot, o.rot + Math.PI / 2]) {
    const nx = Math.cos(ang), nz = -Math.sin(ang), pr = P => { let lo = 1e9, hi = -1e9; for (const p of P) { const d = p.x * nx + p.z * nz; lo = Math.min(lo, d); hi = Math.max(hi, d); } return [lo, hi]; };
    const [a0, a1] = pr(A), [b0, b1] = pr(B); if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}
const clearOfRoad = (o, m) => { for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const p = toWorld(o, o.hx * i / 2, o.hz * j / 2); if (roadDist(p.x, p.z) < m) return false; } return true; };
// point at arc length s on a road, with heading
export function along(id, s) {
  const p = PATHS[id].path; let i = 0, acc = 0;
  for (; i < p.length - 2; i++) { const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]); if (acc + l > s) break; acc += l; }
  const [ax, az] = p[i], [bx, bz] = p[i + 1], l = Math.hypot(bx - ax, bz - az), t = Math.min(1, (s - acc) / l);
  return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, rot: Math.atan2(bx - ax, bz - az) };
}
// a spot beside the road facing it. side +1 = left of travel. off = from the road edge to the object's centre
export function beside(id, s, side, off, turn = 0) {
  const p = along(id, s), d = PATHS[id].width / 2 + off, nx = Math.cos(p.rot) * side, nz = -Math.sin(p.rot) * side;
  const x = p.x + nx * d, z = p.z + nz * d; return { x, z, rot: Math.atan2(-nx, -nz) + turn };
}

/* ---------- village ---------- */
function planVillage() {
  const R = rng(4207), V = PLACES.village, items = [];
  const put = (o, roadM = 2.2, m = 2.2) => {
    if (Math.hypot(o.x - V.x, o.z - V.z) + Math.max(o.hx, o.hz) > V.r + 6) return null;
    if (!clearOfRoad(o, roadM) || items.some(i => overlaps(o, i, m))) return null;
    items.push(o); return o;
  };
  { const [x, z] = villageAt(-34, -38); put({ type: 'temple', x, z, rot: Math.atan2(.5736, -.8192), hx: 9.5, hz: 13 }, 3); }
  put({ type: 'teastall', ...beside('main', 18, 1, 4.6), hx: 3, hz: 2.4 }, 1.2);
  put({ type: 'well', ...beside('main', 43, -1, 6), hx: 2.2, hz: 2.2 }, 2);
  for (const [s, off] of [[13, 2.6], [20, 2.4]]) items.push({ type: 'parking', ...beside('main', s, -1, off), hx: 2.6, hz: 1.6 }); // the officer's jeep and bike
  let n = 0; const kinds = ['big', 'gable', 'hip', 'gable', 'small', 'hip', 'big', 'small'];
  const tryHouse = (id, s, side, back) => {
    const kind = kinds[n % kinds.length], w = kind === 'big' ? 6.2 : kind === 'small' ? 3.7 : 4.9, d = kind === 'big' ? 5 : kind === 'small' ? 3.5 : 4.3;
    const o = { type: 'house', kind, id: n, hx: w + .7, hz: d + .7, w, d, ...beside(id, s, side, d + 4.6 + back + R() * 2.5, (R() - .5) * .22) };
    if (put(o, 2.6, 2.6)) { n++; return true; } return false;
  };
  for (const [id, len] of [['main', 122], ['north', 190]]) for (const side of [1, -1]) for (let s = 12 + R() * 5; s < len;) s += tryHouse(id, s, side, 0) ? 17 + R() * 6 : 2.5;
  // The lanes get houses on both sides, a little closer to the street.
  for (const [id, most] of [['southStreet', 24], ['crossStreet', 16], ['hillStreet', 24], ['eastStreet', 20], ['windingStreet', 20], ['southWinding', 30], ['westRound', 40], ['southEastLane', 24], ['northEastLane', 24]]) { const p = PATHS[id].path, len = p.length * 2, end = n + most; for (const side of [1, -1]) for (let s = 8 + R() * 4; s < len - 6 && n < (side > 0 ? end - (most >> 1) : end);) s += tryHouse(id, s, side, -1.6) ? 15 + R() * 4 : 2; }
  // Homes in the middle of the blocks, behind those on the street.
  for (const id of ['hillStreet', 'crossStreet', 'southStreet', 'westRound', 'southWinding', 'northEastLane', 'eastStreet']) for (const side of [1, -1]) for (let s = 6; s < PATHS[id].path.length * 2 && n < 100;) s += tryHouse(id, s, side, 11 + R() * 5) ? 17 : 2.5;
  const houses = items.filter(i => i.type === 'house');
  houses.forEach((h, i) => { h.sitter = i % 5 === 1; }); // someone sits on this veranda
  for (const h of houses) { // laterite walls along the road side with a gap for the gate
    const g = 1.7, z = h.hz + 2.7 + R() * .5; if (R() < .15) continue;
    for (const s of [-1, 1]) for (const l of [h.hx + 1.6 - g, h.hx - g, h.hx * .6 - g]) { if (l < 1.5) continue; const o = { type: 'cwall', ...toWorld(h, s * (g + l / 2), z), rot: h.rot, hx: l / 2, hz: .16, post: -s }; if (put(o, .7, .25)) break; }
  }
  for (const [type, hx, hz, count] of [['cattleshed', 3.4, 2.4, 2], ['haystack', 2, 2, 10], ['shed', 2.2, 1.8, 9], ['cart', 1.4, 2.8, 4], ['tank', 1.2, 1.2, 9], ['clothesline', 3, .4, 15]]) {
    let c = 0; for (let t = 0; t < 500 && c < count; t++) {
      const h = houses[Math.floor(R() * houses.length)], sd = R() < .5 ? -1 : 1;
      const p = R() < .5 ? toWorld(h, sd * (h.hx + hx + 1.2 + R() * 2), (R() - .5) * h.hz * 1.4) : toWorld(h, (R() - .5) * h.hx, -(h.hz + hz + 1.2 + R() * 3));
      if (put({ type, id: c, ...p, rot: h.rot + (type === 'haystack' ? R() * 6 : (R() - .5) * .5), hx, hz }, 1, .5)) c++;
    }
  }
  return items;
}

// Closed rounds through the village for people on foot and on bicycles: [road, where to join it, where to leave it] in walking order.
const X = villageAt, O = X(0, 0), Y = X(-44, 8), ROUNDS = [
  [['southStreet', O, X(0, -62)], ['crossStreet', X(0, -62), X(75, -62)], ['eastStreet', X(75, -62), X(75, 0)], ['main', X(75, 0), O]],
  [['north', O, X(-50, 55)], ['hillStreet', X(-50, 55), X(75, 55)], ['eastStreet', X(75, 55), X(75, 0)], ['main', X(75, 0), O]],
  [['north', O, Y], ['windingStreet', Y, X(-78, -22)], ['southWinding', X(-78, -22), X(0, -141)], ['southStreet', X(0, -141), O]],
  [['main', O, X(75, 0)], ['eastStreet', X(75, 0), X(75, -62)], ['crossStreet', X(75, -62), X(0, -62)], ['southStreet', X(0, -62), O]],
  [['southStreet', X(0, -62), X(0, -118)], ['southEastLane', X(0, -118), X(95, -62)], ['crossStreet', X(95, -62), X(0, -62)]],
  [['north', O, X(-32, 112)], ['northEastLane', X(-32, 112), X(75, 55)], ['eastStreet', X(75, 55), X(75, 0)], ['main', X(75, 0), O]],
  [['north', Y, X(-63, 83)], ['westRound', X(-63, 83), X(-138, -20)], ['windingStreet', X(-138, -20), Y]],
  [['windingStreet', X(-78, -22), X(-138, -20)], ['westRound', X(-138, -20), X(-88, -85)], ['southWinding', X(-88, -85), X(-78, -22)]],
];
const LONG = [['main', O, [620, 620]], ['', [620, 620], [738, 620]], ['southRoad', [738, 620], X(0, -141)], ['southStreet', X(0, -141), O]]; // to the market by one road and home by the other
const closeRound = parts => {
  const raw = [];
  for (const [id, a, b] of parts) { if (!id) { const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2); for (let q = 0; q <= n; q++) raw.push([a[0] + (b[0] - a[0]) * q / n, a[1] + (b[1] - a[1]) * q / n, TOWN_GRID.w / 2]); continue; } const p = PATHS[id].path, i = nearestOnPath(p, ...a), j = nearestOnPath(p, ...b), fwd = i.i + i.t <= j.i + j.t, cut = fwd ? p.slice(i.i + 1, j.i + 1) : p.slice(j.i + 1, i.i + 1).reverse(); const w = PATHS[id].width / 2; for (const q of [[i.x, i.z], ...cut, [j.x, j.z]]) raw.push([q[0], q[1], w]); }
  let pts = raw.filter((p, i) => !i || Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]) > .5);
  for (let k = 0; k < 3; k++) pts = pts.map((p, i) => { const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4, p[2]]; }); // corners a bicycle can take
  let s = 0; const out = pts.map((p, i) => { if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); return { x: p[0], z: p[1], w: p[2], s }; }); out.total = s + Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]); return out;
};
export const villageRounds = ROUNDS.map(closeRound), longRound = closeRound(LONG);

/* ---------- town: street grid ---------- */
export const TOWN = { cx: 620, cz: 620, streetsX: TOWN_GRID.x, streetsZ: TOWN_GRID.z, w: TOWN_GRID.w, bend: TOWN_GRID.bend, turn: TOWN_GRID.turn, x0: 500, x1: 738, z0: 536, z1: 706, walk: 1.7 };
// distance from the edge of the nearest town street
export const townDist = (x, z) => { let m = 1e9; for (const s of STREETS) m = Math.min(m, nearestOnPath(s.points, x, z).d - s.width / 2); return m; };
function planTown() {
  const R = rng(991), T = TOWN, items = [], hw = T.w / 2 + T.walk, cn = hw + 5; // cn: shops start this far from a junction, behind its rounded kerb
  let id = 0;
  const row = (axis, line, side, a, b, minF, maxF, depth, density) => {       // buildings along a street; side: +1 = greater coordinate
    for (let p = a; p < b - minF + .01;) {
      let f = Math.min(b - p, minF + R() * (maxF - minF)); if (b - p - f < minF) f = b - p > maxF + 1.5 ? (b - p) / 2 : b - p;
      const d = depth * (.85 + R() * .3), c = line + side * (hw + d / 2), m = p + f / 2;
      const o = axis === 'x' ? { x: m, z: c, rot: side > 0 ? Math.PI : 0 } : { x: c, z: m, rot: side > 0 ? -Math.PI / 2 : Math.PI / 2 };
      Object.assign(o, { type: 'shop', hx: f / 2 - .06, hz: d / 2 }); p += f + (R() < .22 ? 1.4 : 0);
      if (R() < density && clearOfRoad(o, axis === 'x' && line === 620 ? 1.2 : 2) && !items.some(i => overlaps(o, i, -.02))) { o.id = id++; o.floors = R() < .18 ? 1 : R() < .62 ? 2 : 3; items.push(o); }
    }
  };
  const [xa, xb, xc] = T.streetsX, [za, zb, zc] = T.streetsZ;
  // the buyer's godown holds the south-east corner, set back behind a yard
  const godown = { type: 'godown', x: 672, z: 698, rot: Math.PI, hx: 11, hz: 7.5 }; items.push(godown);
  items.push({ type: 'busshelter', x: 512, z: 612.4, rot: 0, hx: 3.2, hz: 1.2 }, { type: 'mosque', x: 578, z: 700, rot: Math.PI, hx: 8, hz: 8 });
  for (const s of [-1, 1]) { row('x', zb, s, xa + cn, xb - cn, 7.5, 12, 11, 1); row('x', zb, s, xb + cn, xc - cn, 7.5, 12, 11, 1); }
  for (const s of [-1, 1]) { row('z', xb, s, za + cn, zb - hw - 12.5, 7.5, 12, 10, 1); row('z', xb, s, zb + hw + 12.5, zc - cn, 7.5, 12, 10, 1); }
  row('x', za, -1, xa + hw, xb - hw, 10, 14, 10, .5); row('x', za, -1, xb + hw, xc - hw, 10, 14, 10, .5);
  row('x', zc, 1, xa + hw, xb - hw, 10, 14, 10, .4); row('x', zc, 1, xb + hw, xc - hw, 10, 14, 10, .4);
  row('x', zb, -1, xa - 26, xa - cn, 7, 10, 10, .9); row('x', zb, 1, xa - 26, xa - cn, 7, 10, 10, .9);
  return items;
}

export const village = planVillage(), town = planTown();

/* ---------- farms ---------- */
export const FARM = { x: PLACES.farms.x, z: PLACES.farms.z, rot: .16, plots: [] };
{
  const g = [[-62, -28, 'paddy'], [-26, -28, 'paddy'], [10, -28, 'paddy'], [46, -28, 'banana'], [-62, 2, 'paddy'], [-26, 2, 'paddy'], [10, 2, 'paddy'], [46, 2, 'tapioca'], [-44, 32, 'tapioca'], [-8, 32, 'paddy'], [28, 32, 'banana'], [-8, -56, 'banana'], [-44, -56, 'tapioca'], [28, -56, 'paddy']];
  g.forEach(([x, z, kind], id) => FARM.plots.push({ id, kind, lx: x + 8, lz: z + 10, hx: 16.5, hz: 13.5, ...at(FARM, x + 8, z + 10) }));
}

/* ---------- camps ---------- */
export const CAMP_A = { ...PLACES.campA, rot: 0 }, CAMP_B = { ...PLACES.campB, rot: 0 };
const cs = (C, l) => l.map(([lx, lz, rot = 0, x = {}]) => ({ x: C.x + lx, z: C.z + lz, rot, ...x }));
export const campA = {
  fire: cs(CAMP_A, [[4, 17]])[0],
  tents: cs(CAMP_A, [[14, 21, -2.0], [5, 28, 3.0], [-9, 25, 2.3], [16, -9, -.9]]),
  crates: cs(CAMP_A, [[10, 26.5, .3], [21, 15, 1.2], [-4, 19.5, -.2]]),
  racks: cs(CAMP_A, [[-1, 12.5, .5]]), generator: cs(CAMP_A, [[21, 20, .5]])[0],
  logs: cs(CAMP_A, [[1, 7.5, 1.4], [6, -8, 1.7], [22, -6, -.4], [-15, 20, .9], [12, 12, 1.9]]),
};
export const campB = {
  fire: cs(CAMP_B, [[4, -8]])[0],
  shed: { x: CAMP_B.x + 21, z: CAMP_B.z - 13, rot: -Math.PI / 2, hx: 7, hz: 4.5 },
  tower: { x: CAMP_B.x - 24, z: CAMP_B.z - 16, rot: .4, hx: 1.6, hz: 1.6 },
  tents: cs(CAMP_B, [[-6, -22, .25], [6, -24, -.15], [-17, -4, 1.4], [16, 9, -2.2], [5, 21, 3.0]]),
  crates: cs(CAMP_B, [[13, -17, .2], [12, -9, 1.5], [-10, -13, .8], [9, 13, -.5], [-4, 22, .3]]),
  racks: cs(CAMP_B, [[-2, -15, .2], [-9, 17, 1.2]]), generator: cs(CAMP_B, [[14, -23, .1]])[0],
  logs: cs(CAMP_B, [[-9, -1.5, .4], [6, 4, 1.8], [-19, 21, -.4], [20, 20, 1.1], [-3, 13, .1], [24, 2, .8]]),
};

/* ---------- fighting ground ---------- */
// Sandbag walls to crouch behind and thick bushes to hide in, in rings round each place where there is shooting. The outer ring in the grove is turned so that the way in from the glade passes between two walls.
const ring = (C, r, n, k) => Array.from({ length: n }, (_, i) => { const a = (i + k) / n * 6.283, q = r + (i % 2 ? 1.6 : -1.2); return { x: C.x + Math.cos(a) * q, z: C.z + Math.sin(a) * q, rot: Math.atan2(-Math.cos(a), -Math.sin(a)) }; });
const FIGHT = [[PLACES.campA, campA, [[15, 6, .2], [27, 9, .5]], [[21, 6, .7], [34, 9, .1], [43, 9, .6]]], [PLACES.campB, campB, [[13, 7, .4], [19, 11, .3], [27, 13, .2]], [[20, 5, .1], [39, 10, .5], [47, 9, .1]]], [PLACES.grove, null, [[25, 6, .3], [39, 8, .6]], [[32, 6, .8], [48, 10, .4]]]];
export const COVERS = [], HIDES = [];
for (const [C, camp, walls, bushes] of FIGHT) {
  const props = camp ? Object.values(camp).flat().map(o => ({ x: o.x, z: o.z, r: (o.hx || 1.8) + .6 })) : [], fits = (o, r) => roadDist(o.x, o.z) > r + 1.2 && props.every(p => Math.hypot(p.x - o.x, p.z - o.z) > p.r + r);
  for (const [r, n, k] of walls) for (const o of ring(C, r, n, k)) if (fits(o, 1.5)) { COVERS.push(o); props.push({ x: o.x, z: o.z, r: 2.4 }); }
  for (const [r, n, k] of bushes) for (const o of ring(C, r, n, k)) if (fits(o, 1.6)) { HIDES.push({ x: o.x, z: o.z }); props.push({ x: o.x, z: o.z, r: 1.6 }); }
}

/* ---------- spawns ---------- */
export function planSpawns() {
  const R = rng(77), houses = village.filter(i => i.type === 'house'), one = t => village.find(i => i.type === t), tea = one('teastall'), temple = one('temple');
  const S = {};
  S.villagers = houses.filter((_, i) => i % 2 === 0).map(h => at(h, (R() - .5) * h.w, h.hz + 1.3, (R() - .5)));
  S.villagers.push(at(tea, -1.6, 3.1, Math.PI), at(tea, 2.2, 3.4, 2.6), at(temple, 1.5, temple.hz + 1.2), at(one('well'), 0, 3, 3.1));
  S.sitters = houses.filter(h => h.seat).map(h => h.seat);
  S.rounds = villageRounds; S.long = longRound;
  S.informant = [at(tea, 3.6, 1.2, .6), { x: 611.5, z: 613.6, rot: .6 }];
  const jp = beside('main', 13, -1, 2.6); S.jeep = [{ ...jp, rot: along('main', 13).rot }, { x: 158, z: -318, rot: 2 }];
  const bk = beside('main', 20, -1, 2.4); S.bike = [{ ...bk, rot: along('main', 20).rot }, { x: 163, z: -315, rot: 2 }];
  const T = TOWN; S.townsfolk = [];
  for (let i = 0; i < 26; i++) {
    const onX = R() < .7, side = R() < .5 ? -1 : 1, o = T.w / 2 + .9;
    S.townsfolk.push(onX ? { x: 545 + R() * 150, z: T.streetsZ[R() < .6 ? 1 : R() < .5 ? 0 : 2] + side * o, rot: side > 0 ? Math.PI : 0 } : { x: T.streetsX[Math.floor(R() * 3)] + side * o, z: 566 + R() * 108, rot: side > 0 ? -Math.PI / 2 : Math.PI / 2 });
  }
  for (const p of S.townsfolk) { // on the pavement, not in the mouth of a junction or on a bend
    const clear = (v, l, m) => (v = Math.max(l[0] + m, Math.min(l[2] - m, v)), Math.abs(v - l[1]) < 12.5 ? l[1] + (v < l[1] ? -12.5 : 12.5) : v);
    if (T.streetsZ.some(z => Math.abs(Math.abs(p.z - z) - T.w / 2 - .9) < .01)) p.x = clear(p.x, T.streetsX, Math.abs(p.z - 620) < 9 ? 12.5 : T.bend + 1); else p.z = clear(p.z, T.streetsZ, Math.abs(p.x - 620) < 9 ? 12.5 : T.bend + 1);
  }
  S.buyer = [{ x: 672, z: 688.4, rot: Math.PI }];
  S.campA = cs(CAMP_A, [[1.5, 18.5, 1.8], [6.4, 15.6, -.9], [10, 23, 2.6], [-6, 21.5, -2.4], [18, 15, 3], [12, -6, -1.0]]);
  S.campB = cs(CAMP_B, [[1.5, -9.5, 1], [6.5, -6.5, -2.2], [16, -13, -1.5], [-8, -17, 0], [-14, -8, -1.2], [10, 11, -2], [2, 17, 3], [-22, 6, -1.4], [-6, 27, 3], [22, -3, -1.6], [-24, -19.2, 2.6]]);
  S.crates = [...campA.crates.map(c => ({ ...c, camp: 'A' })), ...campB.crates.map(c => ({ ...c, camp: 'B' }))];
  const g = PLACES.grove; S.grove = [[-30, 24], [-14, 38], [18, 34], [34, 14], [30, -18], [-34, -10], [4, 46], [-20, -34]].map(([a, b]) => ({ x: g.x + a, z: g.z + b, rot: Math.atan2(-a, -b) }));
  S.cropRows = [];
  for (const p of FARM.plots) for (let r = -2; r <= 2; r++) for (let c = -1; c <= 1; c++) S.cropRows.push({ ...at(p, c * 10.5, r * 5), kind: p.kind, plot: p.id });
  return S;
}
export { BRIDGE, face };
