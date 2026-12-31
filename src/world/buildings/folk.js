// Places where the officer can sit: { x, y (seat height), z, rot, reach (how near he must stand), view (where the camera starts, from straight behind), inside }.
export const seat = (o, x, y, z, rot, more = {}) => ({ ...toWorld(o, x, z), y, rot: o.rot + rot, reach: 1.5, view: 0, ...more });
// Who works, buys and eats in the market: places for shopkeepers, customers, diners, stall sellers and people on the pavement.
// Every entry: { x, y (floor), z, rot, job, spots? } in world space; `inside` people never leave their shop, `outside` people stand on the pavement.
import { TOWN, toWorld, village } from './plan.js';
const at = (o, x, y, z, rot, job, more = {}) => ({ ...toWorld(o, x, z), y, rot: o.rot + rot, job, ...more });
const spots = (o, l) => l.map(([x, z, rot, act]) => ({ ...toWorld(o, x, z), rot: o.rot + rot, act }));
// One open bay of a shophouse; same measures as interior(): x centre, w width, z front plane, zb back plane, y floor, zf outer face.
export function shopFolk(o, kind, { x, w, z, zb, y, y0, zf, k }) {
  const IN = [], OUT = [], SEATS = [], f = y0 + y, B = Math.PI, keeper = (kx, kz, list) => IN.push(at(o, kx, f, kz, 0, 'keeper', { spots: spots(o, [[kx, kz, 0, 'serve'], ...list]) })), shelf = (kx, d = 0.78) => [kx, zb + d, B, 'pick'];
  const c = x - w * 0.1;
  if (kind === 'eatery') { // two tables with benches on the left, the counter on the right
    const t = x - w * 0.2; keeper(x + w * 0.3, z - 1.25, [[x + w * 0.3, zb + 0.8, B, 'pick'], [x + w * 0.3, z - 2.0, -1.2, 'serve']]);
    for (const [dx, dz, r] of [[-0.27, -1.55, 0], [0.27, -1.55, 0], [-0.25, -2.65, 0], [0.26, -0.65, B]].slice(0, 2 + k % 3)) IN.push(at(o, t + dx, f + 0.45, z + dz, r, 'diner'));
    for (const [dx, dz, r] of [[-0.27, -0.65, B], [0.27, -2.65, 0]]) SEATS.push(seat(o, t + dx, f + 0.45, z + dz, r, { reach: 1.9 - Math.min(0, dz + 0.65), inside: true })); // free places: one by the door, one at the back
  } else if (['office', 'studio', 'salon'].includes(kind)) { IN.push(at(o, x + 0.1, f + 0.45, z - 1.24, 0, 'clerk')); IN.push(at(o, x + w * 0.32, f + 0.45, z - 0.5, -0.4, 'diner')); }
  else if (kind === 'veg') keeper(x + w * 0.25, z - 1.2, [[x, z - 1.3, 0, 'pick'], shelf(x)]);
  else if (kind === 'fish') keeper(x, z - 1.35, [[x - w * 0.25, z - 1.35, 0, 'serve'], [x + w * 0.25, z - 1.35, 0, 'serve']]);
  else if (kind === 'spice') keeper(x, z - 1.45, [[x + w * 0.25, z - 1.4, 0, 'pick'], shelf(x)]);
  else if (['tyre', 'sacks', 'furniture'].includes(kind)) keeper(x + w * (kind === 'sacks' ? 0.1 : 0.36), z - (kind === 'sacks' ? 1.5 : 1.6), [[x + w * (kind === 'sacks' ? 0.28 : 0.34), z - 1.0, 0, 'serve']]);
  else keeper(c, z - 1.18, [[c - w * 0.24, z - 1.18, 0, 'serve'], [c + w * 0.24, z - 1.18, 0, 'serve'], shelf(c), shelf(c + w * 0.2)]);
  // a customer who has come in, beside the counter, looking along the shelves on the side wall
  if (['pharma', 'mobile', 'fancy', 'books', 'hardware', 'tea', 'juice'].includes(kind) && k % 3 !== 1) IN.push(at(o, x + w * 0.34, f, z - 0.95, k % 2 ? 2.4 : 1.75, 'browser'));
  // and one or two at the counter, on the step or the pavement in front
  if (!['office', 'studio', 'salon', 'tyre'].includes(kind) && k % 5 !== 2) { OUT.push(at(o, c - 0.35 + (k % 3) * 0.3, y0, zf + 0.72, B + (k % 2 ? 0.15 : -0.1), 'buyer')); if (k % 4 === 0) OUT.push(at(o, c + 0.55, y0, zf + 0.85, B - 0.35, 'buyer')); }
  return { IN, OUT, SEATS };
}
// Behind and in front of a street stall.
export const stallFolk = (x, y, z, rot, i) => { const o = { x, z, rot }; return { IN: [at(o, 0.1, y, -0.82, 0, 'keeper', { spots: spots(o, [[0.1, -0.82, 0, 'serve'], [-0.5, -0.8, 0, 'pick'], [0.55, -0.8, 0, 'pick']]) })], OUT: i % 3 === 2 ? [] : [at(o, i % 2 ? 0.35 : -0.3, y, 0.92, Math.PI, 'buyer')] }; };
// The tea shop at the village road: the owner, men on the benches with their tea, one at the counter.
export function teaFolk(H) {
  const o = village.find(i => i.type === 'teastall'), y0 = H(o.x, o.z); return [at(o, -0.4, y0 + 0.12, -0.35, 0, 'keeper', { spots: spots(o, [[-0.4, -0.35, 0, 'serve'], [0.9, -0.3, 0, 'serve'], [-1.4, -0.95, Math.PI, 'pick']]) }), at(o, 0.35, y0 + 0.12, 1.45, Math.PI, 'browser'),
    at(o, -2.0, y0 + 0.47, 2.55, 0.1, 'diner'), at(o, -1.2, y0 + 0.47, 2.55, -0.1, 'diner'), at(o, 1.65, y0 + 0.47, 2.58, 0.05, 'diner')];
}
export const teaSeats = H => { const o = village.find(i => i.type === 'teastall'), y = H(o.x, o.z) + 0.47; return [[-0.62, 2.55], [0.75, 2.6]].map(([x, z]) => seat(o, x, y, z, 0, { view: 2.5 })); };
// Friends standing together on the pavement, away from doors, crossings and parked scooters.
export function chats() {
  const d = TOWN.w / 2 + 0.75, [xa, xb, xc] = TOWN.streetsX, [za, zb, zc] = TOWN.streetsZ, out = [], pair = (x, z, along, n = 2) => { const l = along === 'x' ? [[-0.42, 0, Math.PI / 2], [0.42, 0, -Math.PI / 2], [0, 0.62, Math.PI]] : [[0, -0.42, 0], [0, 0.42, Math.PI], [-0.62, 0, Math.PI / 2]]; for (const [dx, dz, rot] of l.slice(0, n)) out.push({ x: x + dx, z: z + dz, rot, job: 'talker' }); };
  pair(xa + 27, zb - d, 'x'); pair(xb + 38, zb - d, 'x'); pair(xb - 21, zb - d, 'x'); pair(xb - d, za + 31, 'z'); pair(xb + d, zc - 21, 'z'); pair(xa + d, zb + 24, 'z'); pair(xc - 24, za + d, 'x'); return out;
}
// Closed walks on the pavements: round the two northern blocks, and there and back along the southern ones, where scooters take up the main street side.
export function pavementRounds() {
  const d = TOWN.w / 2 + TOWN.walk / 2, [xa, xb, xc] = TOWN.streetsX, [za, zb, zc] = TOWN.streetsZ, r0 = TOWN.turn - TOWN.walk / 2, r1 = TOWN.bend - d, close = P => { const q = []; P.forEach((p, i) => { const n = P[(i + 1) % P.length], L = Math.hypot(n[0] - p[0], n[1] - p[1]), m = Math.max(1, Math.round(L / 2)); if (L > 0.05) for (let k = 0; k < m; k++) q.push([p[0] + (n[0] - p[0]) * k / m, p[1] + (n[1] - p[1]) * k / m]); }); let s = 0; const out = q.map((p, i) => { if (i) s += Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1]); return { x: p[0], z: p[1], w: 1.1, s }; }); out.total = s + Math.hypot(q[0][0] - q.at(-1)[0], q[0][1] - q.at(-1)[1]); return out; };
  const arc = (cx, cz, r, a0, a1) => Array.from({ length: 7 }, (_, i) => { const a = a0 + (a1 - a0) * i / 6; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; }), h = Math.PI / 2, block = (x0, x1, z0, z1, r) => close([...arc(x0 + r[0], z0 + r[0], r[0], -2 * h, -h), ...arc(x1 - r[1], z0 + r[1], r[1], -h, 0), ...arc(x1 - r[2], z1 - r[2], r[2], 0, h), ...arc(x0 + r[3], z1 - r[3], r[3], h, 2 * h)]);
  const there = P => close([...P, ...P.slice(1, -1).reverse()]);
  return [block(xa + d, xb - d, za + d, zb - d, [r1, r0, r0, r0]), block(xb + d, xc - d, za + d, zb - d, [r0, r1, r0, r0]),
    there([[xa + d, zb + 13], ...arc(xa + d + r1, zc - d - r1, r1, 2 * h, h), ...arc(xb - d - r0, zc - d - r0, r0, h, 0), [xb - d, zb + 13]]), there([[xb + d, zb + 13], ...arc(xb + d + r0, zc - d - r0, r0, 2 * h, h), ...arc(xc - d - r1, zc - d - r1, r1, h, 0), [xc - d, zb + 13]])];
}
