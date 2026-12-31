// A small Indian scooter, built around the rider like bicycle.js: the origin is the saddle, +z forward. See SCOOT in people-model.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SCOOT } from './people-model.js';

export const SCOOT_SADDLE = .80, SCOOT_BASE = 1.13; // saddle height, distance between the axles
const R = .225, AXLE = R - SCOOT_SADDLE, REAR = -.32, FRONT = REAR + SCOOT_BASE, V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const paint = (g, hex) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const tube = (a, b, r, hex, seg = 8) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return paint(g, hex); };
const box = (x, y, z, w, h, d, hex) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex), ball = (x, y, z, a, b, c, hex, tilt = 0) => paint(new THREE.SphereGeometry(1, 18, 12).scale(a, b, c).rotateX(tilt).translate(x, y, z), hex);
const DARK = 0x1a1b1d, STEEL = 0xa9adb0, RUBBER = 0x171615, PAINTS = [0x8f1c1c, 0x23456e, 0xc9c5b8, 0x3a3d40, 0x1f5a4a, 0xb07a1e], cache = {}; let metal = null;
// A curved sheet: p(u, v) gives a point, drawn from both sides.
function sheet(p, nu, nv, hex) { const g = new THREE.PlaneGeometry(1, 1, nu, nv), a = g.attributes.position; for (let i = 0; i < a.count; i++) a.setXYZ(i, ...p(a.getX(i) + .5, a.getY(i) + .5)); g.computeVertexNormals(); const b = g.clone(), ix = b.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; b.computeVertexNormals(); return [paint(g, hex), paint(b, hex)]; }
function build(hex) {
  const wheel = [paint(new THREE.TorusGeometry(R - .045, .045, 10, 26).rotateY(Math.PI / 2), RUBBER), paint(new THREE.CylinderGeometry(R - .08, R - .08, .05, 20).rotateZ(Math.PI / 2), STEEL), tube(V(-.06, 0, 0), V(.06, 0, 0), .035, DARK)];
  const G = SCOOT.grip, h = SCOOT.head, frame = [
    ball(0, -.27, -.24, .19, .23, .46, hex, .06), box(0, -.38, .04, .30, .20, .20, hex), ball(0, -.13, -.60, .12, .10, .20, hex), // engine cowl and tail
    ball(0, -.055, .02, .145, .055, .22, DARK), ball(0, -.045, -.32, .135, .06, .24, DARK), // seat
    box(0, -.50, .34, .34, .05, .46, hex), box(0, -.472, .34, .30, .012, .42, DARK), // floorboard
    ...sheet((u, v) => { const a = (u - .5) * 2; return [a * (.17 + .09 * Math.sin(v * 2.7)), -.52 + v * .70, .62 - a * a * .13 + v * .02 - (1 - v) ** 3 * .10]; }, 12, 10, hex), // leg shield
    box(0, -.08, -.80, .14, .05, .03, 0xa81c12), box(0, -.24, -.80, .20, .09, .012, 0xe6dfc8), tube(V(.13, -.52, -.12), V(.17, -.50, -.62), .035, STEEL, 10), tube(V(-.11, -.07, -.56), V(.11, -.07, -.56), .011, STEEL), tube(V(-.11, -.07, -.56), V(-.09, -.03, -.78), .011, STEEL), tube(V(.11, -.07, -.56), V(.09, -.03, -.78), .011, STEEL)];
  const fork = [tube(V(0, .20, .60 - h), V(0, -.30, .74 - h), .026, hex), ball(0, .215, .645 - h, .12, .085, .10, hex), ball(0, .20, .725 - h, .062, .055, .03, 0xfff2d0), box(0, .285, .61 - h, .16, .012, .07, DARK)];
  for (const [y0, y1, z0, z1] of [[-.30, AXLE, .75, FRONT]]) for (const x of [-1, 1]) fork.push(tube(V(x * .055, y0, z0 - h), V(x * .055, y1, z1 - h), .016, STEEL));
  fork.push(...sheet((u, v) => { const a = .15 + u * 2.5, k = (v - .5) * 2, r = R + .045 - k * k * .05; return [k * .085, AXLE + Math.sin(a) * r, FRONT - h + Math.cos(a) * r]; }, 14, 6, hex));
  for (const x of [-1, 1]) fork.push(tube(V(x * .08, .215, .62 - h), V(x * (G.x - .05), G.y, G.z + .03 - h), .013, STEEL), tube(V(x * (G.x - .055), G.y, G.z + .02 - h), V(x * (G.x + .055), G.y, G.z - .02 - h), .018, RUBBER), tube(V(x * .20, .22, .60 - h), V(x * .25, .40, .57 - h), .006, STEEL), ball(x * .27, .42, .57 - h, .052, .038, .010, DARK), box(x * .25, .195, .61 - h, .05, .03, .02, 0xd07a18));
  return Object.fromEntries(Object.entries({ wheel, frame, fork }).map(([k, g]) => [k, mergeGeometries(g)]));
}
// Returns { root, update(distance rolled, steering) }. Scooters of one colour share their geometry.
export function createScooter(i = 0) {
  const hex = PAINTS[i % PAINTS.length], parts = cache[hex] ??= build(hex); metal ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .34, metalness: .25 });
  const root = new THREE.Group(), mk = (g, p, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(g, metal); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; };
  mk(parts.frame, root); const fork = mk(parts.fork, root, 0, 0, SCOOT.head), rear = mk(parts.wheel, root, 0, AXLE, REAR), front = mk(parts.wheel, fork, 0, AXLE, FRONT - SCOOT.head);
  return { root, update(rolled, steer) { rear.rotation.x = front.rotation.x = rolled / R; fork.rotation.y = steer; } };
}
