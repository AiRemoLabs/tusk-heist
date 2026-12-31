// A black Indian roadster bicycle, built around the rider: the origin is the saddle, +z forward. See CYCLE in people-model.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CYCLE } from './people-model.js';

export const SADDLE = .93, WHEEL = .34, BASE = 1.14; // saddle height, wheel radius, distance between the axles
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), AXLE = WHEEL - SADDLE, REAR = -.42, FRONT = REAR + BASE;
const paint = (g, hex) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const tube = (a, b, r, hex, seg = 8) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return paint(g, hex); };
const box = (x, y, z, w, h, d, hex) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const arc = (r, t, from, len, y, z, hex) => paint(new THREE.TorusGeometry(r, t, 5, 18, len).rotateZ(from).rotateY(-Math.PI / 2).translate(0, y, z), hex); // angle 0 = forward, a quarter turn = up
const BLACK = 0x14161a, STEEL = 0xa9adb0, RUBBER = 0x1b1a19, HIDE = 0x4a2c1a;
let parts = null, metal = null;
function build() {
  const wheel = [paint(new THREE.TorusGeometry(WHEEL - .02, .02, 8, 30).rotateY(Math.PI / 2), RUBBER), paint(new THREE.TorusGeometry(WHEEL - .045, .011, 6, 30).rotateY(Math.PI / 2), STEEL), tube(V(-.045, 0, 0), V(.045, 0, 0), .02, STEEL)];
  for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; wheel.push(tube(V(i & 1 ? .03 : -.03, 0, 0), V(0, Math.cos(a) * (WHEEL - .05), Math.sin(a) * (WHEEL - .05)), .0016, STEEL, 3)); }
  const K = CYCLE.crank, top = V(0, -.10, .02), hT = V(0, .02, .50), hB = V(0, -.16, .555), frame = [
    tube(K, V(0, -.05, -.01), .015, BLACK), tube(top, hT.clone().lerp(hB, .2), .014, BLACK), tube(K, hB, .016, BLACK), tube(hT, hB, .02, BLACK), tube(V(-.07, K.y, K.z), V(.07, K.y, K.z), .02, STEEL),
    box(0, -.035, -.07, .17, .05, .16, HIDE), box(0, -.03, .07, .06, .04, .16, HIDE), arc(WHEEL + .025, .014, 1.1, 2.3, AXLE, REAR, BLACK),
    box(0, AXLE + WHEEL + .055, REAR - .04, .13, .012, .36, STEEL), box(-.052, (K.y + AXLE) / 2, (K.z + REAR) / 2, .012, .11, K.z - REAR - .04, BLACK), box(0, AXLE + WHEEL - .1, REAR - WHEEL - .035, .03, .045, .012, 0xa81c12)];
  for (const x of [-.05, .05]) frame.push(tube(V(x, AXLE, REAR), V(x * .5, K.y, K.z), .009, BLACK), tube(V(x, AXLE, REAR), V(x * .4, top.y, top.z), .009, BLACK), tube(V(x, AXLE, REAR), V(x, AXLE + WHEEL + .05, REAR - .16), .006, STEEL));
  // Fork, bars and front mudguard turn together about a line through z = CYCLE.head.
  const G = CYCLE.grip, h = CYCLE.head, fork = [tube(V(0, .14, .49 - h), V(0, -.16, .555 - h), .013, STEEL), arc(WHEEL + .025, .014, .75, 1.55, AXLE, FRONT - h, BLACK), box(0, .05, .575 - h, .07, .07, .06, STEEL)];
  for (const x of [-1, 1]) fork.push(tube(V(x * .045, -.17, .56 - h), V(x * .045, AXLE, FRONT - h), .010, BLACK), tube(V(0, .14, .49 - h), V(x * .21, G.y, .52 - h), .011, STEEL), tube(V(x * .21, G.y, .52 - h), V(x * (G.x - .035), G.y, G.z + .07 - h), .011, STEEL), tube(V(x * (G.x - .035), G.y, G.z + .07 - h), V(x * (G.x + .035), G.y, G.z - .07 - h), .016, RUBBER));
  const pedals = [paint(new THREE.TorusGeometry(.085, .008, 5, 22).rotateY(Math.PI / 2).translate(-.06, 0, 0), STEEL)];
  for (const x of [-1, 1]) { const y = x < 0 ? CYCLE.arm : -CYCLE.arm; pedals.push(tube(V(x * .075, 0, 0), V(x * .075, y, 0), .009, STEEL), box(x * .125, y, 0, .09, .02, .07, RUBBER)); }
  metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .35 }); parts = Object.fromEntries(Object.entries({ wheel, frame, fork, pedals }).map(([k, g]) => [k, mergeGeometries(g)]));
}
// Returns { root, update(distance rolled, steering, crank angle) }. Geometry is shared by every bicycle.
export function createBicycle() {
  if (!parts) build(); const root = new THREE.Group(), mk = (g, p, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(g, metal); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; };
  mk(parts.frame, root); const fork = mk(parts.fork, root, 0, 0, CYCLE.head), rear = mk(parts.wheel, root, 0, AXLE, REAR), front = mk(parts.wheel, fork, 0, AXLE, FRONT - CYCLE.head), pedals = mk(parts.pedals, root, 0, CYCLE.crank.y, CYCLE.crank.z);
  return { root, update(rolled, steer, crank) { rear.rotation.x = front.rotation.x = rolled / WHEEL; fork.rotation.y = steer; pedals.rotation.x = crank; } };
}
