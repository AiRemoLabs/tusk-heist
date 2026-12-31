// Jeep and dirt bike built on the downloaded models. Same interface as vehicles.js:
// createJeep({variant, beams}) / createBike({beams, paint}) -> { root, body, spec, seat, exit, light, set, update, dispose }
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { M, lin } from './models.js';
const damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt)), c01 = x => x < 0 ? 0 : x > 1 ? 1 : x, V = (x, y, z) => new THREE.Vector3(x, y, z), cache = {}, once = (k, f) => cache[k] ||= f();
// JP and BP are the handling dimensions the physics was tuned with; JS and BS place the model's own wheels.
const JP = { wheelbase: 2.4, track: 1.44, wheelRadius: .385, halfLength: 1.98, halfWidth: .86, height: 1.98, wheels: [{ x: .72, z: 1.2 }, { x: -.72, z: 1.2 }, { x: .72, z: -1.2 }, { x: -.72, z: -1.2 }] };
const BP = { wheelbase: 1.42, track: 0, wheelRadius: .345, halfLength: 1.07, halfWidth: .40, height: 1.17, wheels: [{ x: 0, z: .74 }, { x: 0, z: -.68 }] };
const JS = { wheelbase: 2.42, track: 1.41, wheelRadius: .4, halfLength: 1.95, halfWidth: .88, height: 1.78, wheels: [{ x: .705, z: 1.24 }, { x: -.705, z: 1.24 }, { x: .705, z: -1.18 }, { x: -.705, z: -1.18 }] }, JY = .815; // model centre above the ground
const BS = { wheelbase: 1.36, track: 0, wheelRadius: .33, halfLength: 1.02, halfWidth: .40, height: 1.18, wheels: [{ x: 0, z: .7 }, { x: 0, z: -.66 }] }, BY = .672;
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }, noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
// Paint colour with laterite mud gathered low down. Textured parts can only be tinted, so green needs a tint above 1 to turn brown.
function soiled(src, low, high, { paint, textured, level, tint = [1, 1, 1] }) {
  const g = src.clone(), p = g.attributes.position, old = src.attributes.color, c = new Float32Array(p.count * 3), mud = textured ? [3.4, 1.35, .85] : lin('#7a3f26');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = Math.min(.96, c01((high - y) / (high - low)) * (.3 + noise(x * 5 + z * 4, y * 6) * .7) * level); for (let j = 0; j < 3; j++) { const own = paint ? paint[j] * (.82 + noise(x * 9 + z * 11, y * 13) * .3) : textured ? tint[j] : old.getComponent(i, j); c[i * 3 + j] = own + (mud[j] - own) * k; } }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
// The jeep is one picture for paint, rubber and canvas; only its green parts are lacquered.
const jeepMat = () => once('jm', () => {
  const o = M.jeep.body.mat, img = o.map.image, w = 256, h = Math.round(256 * img.height / img.width), cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h); const d = x.getImageData(0, 0, w, h), a = d.data;
  for (let i = 0; i < a.length; i += 4) { const k = c01((a[i + 1] / Math.max(1, a[i], a[i + 2]) - 1.02) * 9) * 255; a[i] = k; a[i + 1] = a[i + 2] = 0; } x.putImageData(d, 0, 0); const mask = new THREE.CanvasTexture(cv); mask.flipY = false; mask.wrapS = o.map.wrapS; mask.wrapT = o.map.wrapT; o.map.anisotropy = 8;
  return new THREE.MeshPhysicalMaterial({ map: o.map, normalMap: o.normalMap, normalScale: o.normalScale, roughnessMap: o.roughnessMap, metalnessMap: o.metalnessMap, roughness: o.roughness, metalness: o.metalness, vertexColors: true, clearcoat: .55, clearcoatRoughness: .16, clearcoatMap: mask });
});
const bikeMat = n => once('bm' + n, () => { const o = { paint: M.bike.body_paint, dark: M.bike.body_dark, metal: M.bike.body_metal }[n].mat; return n === 'paint' ? new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .45, metalness: 0, clearcoat: .6, clearcoatRoughness: .14 }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.roughness, metalness: o.metalness }); });

// Panel gaps, louvres and bolts laid onto the surface of a model.
class Fitter {
  constructor(geos) { this.parts = []; const o = []; for (const g of geos) { const p = g.attributes.position; for (let i = 0; i < g.index.count; i++) { const k = g.index.getX(i); o.push(p.getX(k), p.getY(k), p.getZ(k)); } } this.t = new Float32Array(o); this.color = [0, 0, 0]; }
  hit([ox, oy, oz], [dx, dy, dz], reach) {
    const t = this.t; let best = reach, n = null;
    for (let i = 0; i < t.length; i += 9) {
      const ax = t[i], ay = t[i + 1], az = t[i + 2], ux = t[i + 3] - ax, uy = t[i + 4] - ay, uz = t[i + 5] - az, vx = t[i + 6] - ax, vy = t[i + 7] - ay, vz = t[i + 8] - az, hx = dy * vz - dz * vy, hy = dz * vx - dx * vz, hz = dx * vy - dy * vx, det = ux * hx + uy * hy + uz * hz; if (Math.abs(det) < 1e-12) continue;
      const sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * hx + sy * hy + sz * hz) / det; if (u < 0 || u > 1) continue; const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) continue;
      const d = (vx * qx + vy * qy + vz * qz) / det; if (d <= 0 || d >= best) continue; const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) * (nx * dx + ny * dy + nz * dz > 0 ? -1 : 1); best = d; n = [nx / l, ny / l, nz / l];
    }
    return n && { p: V(ox + dx * best, oy + dy * best, oz + dz * best), n: V(...n) };
  }
  put(g) { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(this.color, i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); this.parts.push(g); }
  seam(a, b, dir, r = .0032, lift = 0) {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / .045)); let run = []; const flush = () => { if (run.length > 1) this.put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(run), run.length, r, 5)); run = []; };
    for (let i = 0; i <= n; i++) { const k = i / n, h = this.hit([0, 1, 2].map(j => a[j] + (b[j] - a[j]) * k), dir, .75); if (!h) { flush(); continue; } h.p.addScaledVector(h.n, lift); if (run.length && h.p.distanceTo(run[run.length - 1]) > .09) flush(); run.push(h.p); } flush();
  }
  bolt(at, dir, r = .011) { const h = this.hit(at, dir, .75); if (h) this.put(new THREE.CylinderGeometry(r * .8, r, r * 1.1, 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), h.n)).translate(h.p.x, h.p.y, h.p.z)); }
}
const GAP = lin('#07090a'), STEEL = lin('#6d706c'), trimMat = () => once('tm', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .2 }));
const jeepFit = () => once('jf', () => {
  const f = new Fitter([M.jeep.body.geo]), tails = [.66, -.72].map(x => f.hit([x, -.1, -3], [0, 0, 1], 3)?.p).filter(Boolean);
  for (const s of [-1, 1]) {
    const x = 1.2 * s, I = [-s, 0, 0]; for (let i = 0; i < 8; i++) { const z = .52 + i * .075; f.color = GAP; f.seam([x, .13, z], [x, .29, z], I, .009); f.color = lin('#3c4a30'); f.seam([x, .125, z + .017], [x, .295, z + .017], I, .0075, .004); }
    f.color = GAP; for (const [a, b] of [[[.345, .3], [.345, 1.38]], [[.1, .45], [.345, .45]], [[.34, -1], [.34, -1.45]], [[.2, -1], [.2, -1.45]], [[.2, -1], [.34, -1]], [[.2, -1.45], [.34, -1.45]], [[-.2, 0], [-.2, -.6]]]) f.seam([x, ...a], [x, ...b], I);
    f.color = STEEL; for (let i = 0; i < 6; i++) f.bolt([x, -.235, .02 - i * .12], I, .009); for (let i = 0; i < 7; i++) f.bolt([x, .385, -.95 - i * .12], I, .008); f.bolt([x, .27, -1.42], I, .013); for (const z of [.5, .75, 1, 1.25]) f.bolt([.7 * s, .9, z], [0, -1, 0], .01); for (const [a, b] of [[.62, -.13], [.62, -.21], [.3, -.13], [.3, -.21]]) f.bolt([a * s, b, 2.3], [0, 0, -1], .014);
  }
  const D = [0, -1, 0]; f.color = GAP; f.seam([-.62, 1.2, .3], [.62, 1.2, .3], D); f.seam([-.56, 1.2, 1.37], [.56, 1.2, 1.37], D); f.seam([0, 1.2, .32], [0, 1.2, 1.36], D, .0024); for (let i = 0; i < 9; i++) f.seam([-.2 + i * .05, 1.2, .2], [-.2 + i * .05, 1.2, .27], D, .007); f.color = STEEL; for (let i = 0; i < 9; i++) f.bolt([-.56 + i * .14, 1.2, 1.41], D, .008);
  return { geo: mergeGeometries(f.parts), tails };
});
const bikeFit = () => once('bf', () => {
  const f = new Fitter([M.bike.body_paint.geo]); for (const s of [-1, 1]) { const x = .5 * s, I = [-s, 0, 0]; f.color = GAP; for (let i = 0; i < 4; i++) f.seam([x, .2 - i * .032, .2 - i * .02], [x, .17 - i * .032, .3 - i * .02], I, .006); f.seam([x, .25, .08], [x, -.05, .12], I, .0028); f.seam([x, .2, -.32], [x, .02, -.26], I, .0028); f.seam([x, .16, -.36], [x, .21, -.8], I, .0028); f.color = STEEL; for (const [y, z] of [[.21, .13], [.03, .17], [.13, -.28], [.17, -.44], [.2, -.66]]) f.bolt([x, y, z], I, .009); }
  return mergeGeometries(f.parts);
});
const mesh = (g, m, p, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; p.add(o); return o; }, fine = (g, p) => { const l = new THREE.LOD(); l.addLevel(mesh(g, trimMat(), l, false), 0); l.addLevel(new THREE.Object3D(), 30); p.add(l); };
function beam(root, on, x, y, z, angle, dist) { if (!on) return null; const l = new THREE.SpotLight(0xffe2b0, 0, dist, angle, .55, 1.6); l.position.set(x, y, z); l.target.position.set(x, y - 1.1, z + 14); root.add(l, l.target); return l; }

const STEER_AXIS = V(0, .7, -.71).normalize(), FORK = V(0, .36, .3), FORK_AXIS = V(0, .885, -.465).normalize();
export function createJeep({ variant = 'forest', beams } = {}) {
  const bad = variant === 'poacher', opt = { textured: true, level: bad ? .8 : .3, tint: bad ? [.62, .4, .5] : [1, 1, 1] }, root = new THREE.Group(), body = new THREE.Group(), cab = new THREE.Group(), mat = jeepMat(); root.name = 'jeep-' + variant; root.add(body); cab.position.y = JY; body.add(cab);
  mesh(once('jb' + bad, () => soiled(M.jeep.body.geo, -.5, .25, opt)), mat, cab); fine(jeepFit().geo, cab);
  const lensMat = M.jeep.lens.mat.clone(); lensMat.emissiveMap = lensMat.map; lensMat.emissive.set(0xffedc8); lensMat.emissiveIntensity = 0; mesh(M.jeep.lens.geo, lensMat, cab, false);
  const glass = mesh(M.jeep.glass.geo, once('jg', () => { const g = M.jeep.glass.mat.clone(); g.depthWrite = false; g.side = THREE.DoubleSide; return g; }), cab, false); glass.renderOrder = 2;
  // Glass in the two round mirror cases beside the windscreen; mirrors.js shows the road behind in it.
  const mirrors = [-.7995, .7655].map(x => { const m = mesh(once('jmg', () => new THREE.CircleGeometry(.069, 32).rotateY(Math.PI)), once('jmm', () => new THREE.MeshStandardMaterial({ color: 0xdfe6ea, metalness: 1, roughness: .06 })), cab, false); m.position.set(x, .6065, .2335); return m; });
  const tail = new THREE.MeshStandardMaterial({ color: 0x300604, emissive: 0xff1a0a, emissiveIntensity: 0, roughness: .4 }); for (const p of jeepFit().tails) { const m = mesh(once('jt', () => new THREE.SphereGeometry(.035, 12, 8).scale(1, 1, .5)), tail, cab, false); m.position.copy(p); m.position.z -= .01; }
  const wheel = new THREE.Group(); wheel.position.set(-.346, .498, -.098); cab.add(wheel); mesh(M.jeep.steering.geo.attributes.color ? M.jeep.steering.geo : (M.jeep.steering.geo = soiled(M.jeep.steering.geo, -9, -8, { textured: true, level: 0 })), mat, wheel, false);
  const wg = once('jw' + bad, () => soiled(M.jeep.wheel.geo, -.9, .7, { ...opt, tint: [1, 1, 1] })), wheels = JS.wheels.map(w => { const h = new THREE.Group(), sp = new THREE.Group(); h.position.set(w.x, JS.wheelRadius, w.z); root.add(h); h.add(sp); const m = mesh(wg, mat, sp); if (w.x < 0) m.rotation.y = Math.PI; return { h, sp }; });
  // Keeps the river out of the open tub: hides water behind this lid without drawing anything itself.
  const dry = new THREE.Mesh(once('jd', () => new THREE.PlaneGeometry(1.24, 1.62).rotateX(-Math.PI / 2)), once('jdm', () => new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide }))); dry.position.set(-.01, .10, -.62); dry.renderOrder = -6; dry.layers.set(1); dry.visible = false; cab.add(dry);
  const seat = new THREE.Object3D(), exit = new THREE.Object3D(); seat.position.set(-.346, JY, -.44); exit.position.set(-1.5, 0, -.1); body.add(seat); root.add(exit); const light = beam(body, beams ?? !bad, 0, .95, 1.75, .50, 70);
  const s = { speed: 0, steer: 0, suspension: [0, 0, 0, 0], brake: 0, lights: false }, spin = [0, 0, 0, 0], sus = [0, 0, 0, 0]; let st = 0, lx = 0, br = 0, last = 0, roll = 0, dip = 0;
  const api = { root, body, spec: JP, seat, mirrors, exit, light, set(o) { Object.assign(s, o); }, update(dt) {
    st = damp(st, s.steer || 0, 14, dt); lx = damp(lx, s.lights ? 1 : 0, 16, dt); br = damp(br, s.brake ? 1 : 0, 25, dt); if (light) light.intensity = lx * 300; lensMat.emissiveIntensity = lx * 6; tail.emissiveIntensity = lx * 2 + br * 6;
    dry.visible = s.water > .3 && s.water < .95; const v = s.speed || 0, k = Math.tan(st) / JS.wheelbase, cl = (x, m) => Math.max(-m, Math.min(m, x)); if (dt > 0) { const push = (v - last) / dt; last = v; roll = damp(roll, cl(v * v * k * -.0085, .065), 5, dt); dip = damp(dip, cl(-push * .006, .035), 5, dt); } body.rotation.set(dip, 0, roll); // leans on its springs a little more than the physics body
    wheels.forEach((w, i) => { const q = JS.wheels[i]; sus[i] = damp(sus[i], s.suspension?.[i] || 0, 40, dt); w.h.position.y = JS.wheelRadius + sus[i]; w.h.rotation.y = i < 2 ? st : 0; spin[i] = (spin[i] + v * (1 - k * q.x) * dt / JS.wheelRadius) % 6.28318; w.sp.rotation.x = spin[i]; }); wheel.quaternion.setFromAxisAngle(STEER_AXIS, st * 2.2); seat.userData.steer = st;
  }, dispose() { lensMat.dispose(); tail.dispose(); root.removeFromParent(); } };
  api.update(0); return api;
}
export function createBike({ beams = true, paint = '#7f3a30' } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(), cab = new THREE.Group(), fork = new THREE.Group(); root.name = 'bike'; root.add(body); cab.position.y = BY; body.add(cab); fork.position.copy(FORK); cab.add(fork);
  const add = (part, p, low, high, off) => { for (const n of ['paint', 'dark', 'metal']) { const src = M.bike[`${part}_${n}`]; if (!src) continue; const m = mesh(once(`b${part}${n}${n === 'paint' ? paint : ''}`, () => soiled(src.geo, low, high, { level: .4, paint: n === 'paint' ? lin(paint) : null })), bikeMat(n), p); if (off) m.position.copy(off).negate(); } };
  add('body', cab, -.5, .3); add('fork', fork, -.5, .3, FORK); fine(bikeFit(), cab);
  const wheels = BS.wheels.map((w, i) => { const h = new THREE.Group(), sp = new THREE.Group(); h.position.set(0, BS.wheelRadius, w.z); body.add(h); h.add(sp); add(i ? 'rear' : 'front', sp, -.9, .7); return { h, sp }; });
  const seat = new THREE.Object3D(), exit = new THREE.Object3D(); seat.position.set(0, .25 + BY, -.16); exit.position.set(.85, 0, -.1); body.add(seat); root.add(exit); const light = beam(fork, beams, 0, .1, .35, .42, 55);
  const s = { speed: 0, steer: 0, suspension: [0, 0], lean: 0, brake: 0, lights: false }; let st = 0, sp = 0, lx = 0; const sus = [0, 0];
  const api = { root, body, spec: BP, seat, exit, light, set(o) { Object.assign(s, o); }, update(dt) {
    st = damp(st, s.steer || 0, 14, dt); lx = damp(lx, s.lights ? 1 : 0, 16, dt); if (light) light.intensity = lx * 180; sp = (sp + (s.speed || 0) * dt / BS.wheelRadius) % 6.28318; body.rotation.set(0, 0, s.lean || 0); fork.quaternion.setFromAxisAngle(FORK_AXIS, st);
    wheels.forEach((w, i) => { sus[i] = damp(sus[i], s.suspension?.[i] || 0, 35, dt); w.h.position.y = BS.wheelRadius + sus[i]; w.h.rotation.y = i ? 0 : st; w.sp.rotation.x = sp; }); seat.userData.steer = st;
  }, dispose() { root.removeFromParent(); } };
  api.update(0); return api;
}
