// People built on the downloaded officer and mundu models. Same interface as human.js:
// createPerson({role, seed}) -> { root, muzzle, height, outfit, set, update, dispose }
// Poses are worked out with the officer's right at +x and mirrored to this engine's axes at the very end (see `out`).
import { eyesOnly } from './eyes.js';
import { COSTUMES, costume } from './costumes.js';
import * as THREE from 'three';
import { M, lin } from './models.js';
import { weaponMesh } from './weapons.js';
import { outfit as look } from './human.js';
import { COMMON, commonLook, commonMaterial } from './commoners.js';

const H = { hips: 0, spine: 1, chest: 2, head: 3, aL: 4, hL: 6, aR: 7, hR: 9, tL: 10, tR: 13 };
const DEFS = [[-1, 0, .98, 0], [0, 0, 1.1, 0], [1, 0, 1.27, -.01], [2, 0, 1.53, 0], [2, -.19, 1.44, -.01], [4, -.245, 1.17, -.02], [5, -.265, .92, .02], [2, .19, 1.44, -.01], [7, .245, 1.17, -.02], [8, .265, .92, .02], [0, -.095, .94, 0], [10, -.105, .51, .015], [11, -.11, .09, -.02], [0, .095, .94, 0], [13, .105, .51, .015], [14, .11, .09, -.02]];
const REST = DEFS.map(d => new THREE.Vector3(d[1], d[2], d[3])), INV = REST.map(p => new THREE.Matrix4().makeTranslation(p.x, -p.y, -p.z));
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, c01 = x => clamp(x, 0, 1), lerp = (a, b, t) => a + (b - a) * t, ease = r => 1 - Math.exp(-r), sst = (a, b, x) => { const t = c01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const V = (x, y, z) => new THREE.Vector3(x, y, z), E = new THREE.Euler(), ypr = (y, x, z, q = new THREE.Quaternion()) => q.setFromEuler(E.set(x, y, z, 'YXZ')), mix = (a, b, t) => a.clone().lerp(b, t), rot = (v, q) => v.applyQuaternion(q);
const LM = new THREE.Matrix4(), LX = V(), LY = V(), LZ = V(), facing = (f, u) => { LZ.copy(f).normalize(); LX.crossVectors(u, LZ).normalize(); LY.crossVectors(LZ, LX); return new THREE.Quaternion().setFromRotationMatrix(LM.makeBasis(LX, LY, LZ)); };

class Rig {
  constructor(rest = REST) { this.rest = rest; this.abs = DEFS.map(() => new THREE.Quaternion()); this.pos = rest.map(p => p.clone()); this.l = new THREE.Quaternion(); }
  place(i) { const p = DEFS[i][0]; return p < 0 ? this.pos[i] : this.pos[i].copy(this.rest[i]).sub(this.rest[p]).applyQuaternion(this.abs[p]).add(this.pos[p]); }
  turn(i, x, y = 0, z = 0) { this.place(i); const p = DEFS[i][0]; ypr(y, x, z, this.l); if (p < 0) this.abs[i].copy(this.l); else this.abs[i].copy(this.abs[p]).multiply(this.l); }
  aim(i, c, dir) { this.place(i); this.abs[i].setFromUnitVectors(this.rest[c].clone().sub(this.rest[i]).normalize(), dir); }
  reach(i, target, pole) {
    const REST = this.rest, s = this.place(i).clone(), l1 = REST[i].distanceTo(REST[i + 1]), l2 = REST[i + 1].distanceTo(REST[i + 2]), to = target.clone().sub(s), d = Math.min(to.length(), (l1 + l2) * .999); to.normalize();
    const cos = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), side = pole.clone().sub(to.clone().multiplyScalar(pole.dot(to))).normalize();
    this.aim(i, i + 1, to.clone().multiplyScalar(cos).add(side.multiplyScalar(Math.sqrt(1 - cos * cos))));
    const mid = this.place(i + 1).clone(); this.aim(i + 1, i + 2, s.add(to.multiplyScalar(d)).sub(mid).normalize());
  }
  grasp(h, dir, palm) { this.place(h); const rest = facing(V(0, -.96, .28), V(h === H.hL ? 1 : -1, 0, 0)), z = dir.normalize(), y = palm.sub(z.clone().multiplyScalar(palm.dot(z))).normalize(); this.abs[h].copy(facing(z, y)).multiply(rest.conjugate()); }
}

// ---------- looks ----------
const PART = { skin: 0, shirt: 1, lower: 2, boots: 3, hair: 4, eye: 5, hem: 6, scarf: 7, hat: 8 };
const OFFICER = { model: 'officer', shirt: '#a8946a', lower: '#5d5940', boots: '#3a2a1e', skin: '#cdb8a9', hat: '#7a6a48' }, BOSS = { model: 'mundu', shirt: '#d8d0bd', lower: '#c9c2b0', hem: '#8a6a2a', boots: '#241a14', skin: '#cab2a6' }, BUYER = { model: 'officer', shirt: '#c3ccd6', lower: '#2f3542', boots: '#1d1714', skin: '#d4bfb1' };
const GANG = [{ model: 'mundu', shirt: '#5a5d52', lower: '#8d8674', hem: '#5b4a2c', boots: '#2a211a', skin: '#c8b0a4', scarf: '#6b3227' }, { model: 'mundu', shirt: '#7d4232', lower: '#4d5566', hem: '#30384a', boots: '#2a211a', skin: '#c4aa9c' }, { model: 'mundu', shirt: '#46586e', lower: '#6e5d49', hem: '#41342a', boots: '#2a211a', skin: '#b89e92', scarf: '#4a4d3a' }, { model: 'mundu', shirt: '#6c7156', lower: '#3f4a42', hem: '#2a322c', boots: '#2a211a', skin: '#cdb6aa', scarf: '#2f3336' }];
function dress(role, i) {
  if (role === 'officer') return OFFICER; if (role === 'boss') return BOSS; if (role === 'buyer') return BUYER; if (role === 'poacher') return GANG[(i - 1) % 4];
  return GANG[0];
}
const geos = new Map(), mats = {};
// Adds a second hand shape, closed round a bar 4 cm thick (morph target 0). The model's own hands are half open.
function closeHands(g) {
  const p = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, D = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) for (const [b, sd] of [[H.hL, 1], [H.hR, -1]]) {
    let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === b) w += sw.getComponent(i, k); if (w < .5) continue;
    // along the hand, toward the palm, toward the thumb (metres from the wrist)
    const y = p.getY(i) - .92, z = p.getZ(i) - .02, al = -.96 * y + .28 * z, pa = -sd * (p.getX(i) - sd * .265), th = .28 * y + .96 * z;
    const finger = sst(.060, .072, al) * sst(.078, .098, al + Math.max(0, pa) * .5), thumb = sst(.012, .026, th) * sst(.062, .050, al) * sst(.040, .062, pa);
    const a = (finger * lerp(-.32, .38, sst(-.052, -.040, th)) - thumb * .70) * w; if (!a) continue;
    const [ox, oy] = thumb > finger ? [.025, .055] : [.088, .005], c = Math.cos(a), q = Math.sin(a), u = al - ox, v = pa - oy, dl = u * c - v * q - u, dp = u * q + v * c - v;
    D[i * 3] = -sd * dp; D[i * 3 + 1] = -.96 * dl; D[i * 3 + 2] = .28 * dl;
  }
  g.morphAttributes.position = [new THREE.BufferAttribute(D, 3)]; g.morphTargetsRelative = true;
}
function body(id, o) {
  const key = id + JSON.stringify(o); let g = geos.get(key); if (g) return g;
  const src = Object.values(M[id])[0].geo, part = src.attributes.uv1, n = part.count, tint = [], set = (p, c) => { tint[p] = lin(c); };
  set(PART.skin, o.skin); set(PART.shirt, o.shirt); set(PART.lower, o.lower); set(PART.boots, o.boots); set(PART.hair, '#1c1613'); set(PART.eye, '#d8d2ca'); set(PART.hem, o.hem ?? o.lower); set(PART.scarf, o.scarf ?? '#000000'); set(PART.hat, o.hat ?? '#000000');
  const P = i => Math.round(part.getX(i)), col = new Float32Array(n * 3), idx = []; for (let i = 0; i < n; i++) col.set(tint[P(i)], i * 3);
  for (let i = 0; i < src.index.count; i += 3) { const a = src.index.getX(i), p = P(a); if ((p === PART.scarf && !o.scarf) || (p === PART.hat && !o.hat)) continue; idx.push(a, src.index.getX(i + 1), src.index.getX(i + 2)); }
  g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) g.setAttribute(k, src.attributes[k]); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); if (id.startsWith('officer')) closeHands(g); g.boundingSphere = new THREE.Sphere(V(0, .9, 0), 1.6); geos.set(key, g); return g;
}
const material = id => mats[id] ||= (() => { const m = Object.values(M[id])[0].mat.clone(); m.vertexColors = true; m.metalness = 0; m.roughness = .82; if (m.map) m.map.anisotropy = 8; return m; })();

// Bone positions measured on a villager's own body (tools/people/bake.mjs), in the rig's axes.
const jointsOf = id => geos.get('J' + id) || (() => { const j = Object.values(M[id])[0].joints, v = a => V(-a[0], a[1], a[2]), r = REST.map(p => p.clone()); [[4, 'S'], [5, 'E'], [6, 'W'], [7, 'S2'], [8, 'E2'], [9, 'W2']].forEach(([i, k]) => r[i].copy(v(j[k]))); r[3].y = 1.49; geos.set('J' + id, r); return r; })();
// The officer's clothes darken and shine up to the height the water reached, then dry.
function wetMaterial(src) {
  const m = src.clone(); m.userData.wet = { value: new THREE.Vector2(0, 0) }; m.customProgramCacheKey = () => 'officer-wet';
  m.onBeforeCompile = s => {
    eyesOnly(s); s.uniforms.uWet = m.userData.wet; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; uniform vec2 uWet;').replace('#include <color_fragment>', `#include <color_fragment>
      float wetE=uWet.x+.018*sin(vRest.x*41.+vRest.z*23.)+.012*sin(vRest.x*97.-vRest.z*61.); float wetK=uWet.y*smoothstep(wetE+.05,wetE-.02,vRest.y); diffuseColor.rgb*=mix(vec3(1.),vec3(.46,.44,.42),wetK);`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.34,wetK);');
  }; return m;
}
const MAG = new THREE.BoxGeometry(.02, .075, .06), MAGM = new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: .45, metalness: .7 });
let groundAt = null; export const setGround = f => { groundAt = f; };
const PALM = { officer: [.072, .042], mundu: [.115, .030] }; // from the wrist joint to the middle of the closed hand: along it, and toward the palm
const GUN_OFF = V(0, -.029, -.262); // this game's rifle starts at the butt, the poses expect it to start near the bolt
// The jeep's steering wheel, seen from the driver's seat: centre, axis toward the driver, and the way to its top.
const RIM = V(0, .498, .342), RIM_AXIS = V(0, .7, -.71).normalize(), RIM_UP = V(0, .71, .7).normalize();
// A bicycle measured from its saddle; also used to build it (props/bicycle.js).
export const SCOOT = { grip: V(.30, .235, .54), head: .66 };
export const CYCLE = { crank: V(0, -.66, .20), arm: .165, grip: V(.27, .17, .40), head: .55 };
const FORK = V(0, .36, .3), FORK_AXIS = V(0, .885, -.465).normalize(), BIKE_SEAT = V(0, .25, -.16);

export function createPerson({ role = 'villager', seed = 1 } = {}) {
  const common = role === 'villager' || role === 'towns' ? commonLook(role, seed, look(role, seed).fem) : null; // men who are not in the list wear the officer's body
  const o = common || dress(role, seed), rest = common ? jointsOf(common.model) : REST, root = new THREE.Group(), rigG = new THREE.Group(), rig = new Rig(rest), size = common ? common.size : role === 'officer' ? 1 : .95 + ((seed * 7) % 6) * .016; root.name = 'human-' + role; root.add(rigG); rigG.scale.setScalar(size);
  const bones = DEFS.map(() => new THREE.Bone()); bones.forEach(b => rigG.add(b)); const skel = new THREE.Skeleton(bones, common ? rest.map(p => new THREE.Matrix4().makeTranslation(p.x, -p.y, -p.z)) : INV.map(m => m.clone())), lod = new THREE.LOD();
  const mk = (geo, mat) => { const m = new THREE.SkinnedMesh(geo, mat); m.bind(skel, new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(V(0, .9, 0), 1.6); m.computeBoundingSphere = () => {}; return m; };
  const cm = common && commonMaterial(common), wet = role === 'officer' ? wetMaterial(material(o.model)) : null;
  if (common) { lod.addLevel(mk(M[o.model].full.geo, cm), 0); lod.addLevel(mk(M[o.model].light.geo, cm), 14, .1); } else { lod.addLevel(mk(body(o.model, o), wet || material(o.model)), 0); lod.addLevel(mk(body(o.model + '_light', o), wet || material(o.model)), 16, .1); } rigG.add(lod);
  const gun = new THREE.Group(), held = {}, muzzle = new THREE.Object3D(); rigG.add(gun); root.add(muzzle); const spare = new THREE.Mesh(MAG, MAGM); spare.castShadow = true; spare.visible = false; rigG.add(spare); let cur = null;
  const s = { speed: 0, aim: false, aimPitch: 0, crouch: false, dead: false, seated: null, cheer: false, weapon: null, reload: 0, wet: 0, wetY: 0, steer: 0, look: 0, ground: null, act: null };
  let t = (seed * 3.7) % 9, phase = 0, walk = 0, aim = 0, hold = -1, cr = 0, recoil = 0, down = -1, cheer = 0, busy = 0, doing = null, head = 0, fresh = true;
  const gq = new THREE.Quaternion(), gp = V(), WP = V();

  function stand(dt) {
    const dp = (a, b, r) => fresh ? b : lerp(a, b, ease(r * dt)), sp = Math.abs(s.speed) / size, W = s.weapon, rifle = W === 'rifle', side = W && !rifle, dz = s.speed < 0 ? -1 : 1, pitch = s.aimPitch || 0;
    hold = dp(hold, rifle ? 1 : 0, 9); walk = dp(walk, c01(sp / .7), 10); aim = dp(aim, s.aim && W ? 1 : 0, 12); cr = dp(cr, s.crouch ? 1 : 0, 9); cheer = dp(cheer, s.cheer ? 1 : 0, 6); if (s.act) doing = s.act; busy = dp(busy, s.act ? 1 : 0, 4); head = dp(head, -clamp(s.look || 0, -1.1, 1.1), 5);
    const run = c01((sp - 2.4) / 2.6), L = lerp(1.35, 2.75, run) * (1 - cr * .3), duty = lerp(.62, .4, run), w2 = Math.PI * 2, two = aim * (rifle ? 1 : .25); phase += sp * dt / L;
    root.updateWorldMatrix(true, false); const e = root.matrixWorld.elements, gf = s.ground || groundAt;
    const ground = (lx, lz) => { if (!gf) return 0; const d = gf(e[12] - lx * e[0] + lz * e[8], e[14] - lx * e[2] + lz * e[10]) - e[13]; return Math.abs(d) > .45 ? 0 : d / size; };
    const c = cr * .42, bob = Math.sin(phase * w2 * 2) * lerp(.016, .045, run) * walk; rig.pos[0].set(Math.sin(phase * w2) * .015 * walk, .95 - c + bob - run * .03, -c * .25);
    const twist = Math.sin(phase * w2) * lerp(.1, .22, run) * walk * dz, lean = run * .2 * walk + cr * .35; ypr(twist * .6, lean * .4, 0, rig.abs[0]);
    rig.turn(H.spine, lean * .4 + Math.sin(t * 1.7) * .012, -twist * .8 + two * .35); rig.turn(H.chest, lean * .2 - aim * pitch * .4 - recoil * .05, -twist * .6 + two * .3);
    rig.place(H.head); ypr(-two * .05 + head * (1 - aim), -pitch * aim + cr * .05, two * -.12, rig.abs[H.head]);
    const A = duty * L / 2;
    for (const [b, off, x] of [[H.tL, 0, -.105], [H.tR, .5, .105]]) {
      const f = (phase + off) % 1, swing = f >= duty, q = swing ? (f - duty) / (1 - duty) : f / duty, k = (swing ? -A + sst(0, 1, q) * 2 * A : A - q * 2 * A) * walk, lift = swing ? Math.sin(q * Math.PI) * lerp(.11, .3, run) * walk : 0, l = b === H.tL;
      const fx = x + (l ? -.03 : .03) * (1 - walk + cr), fz = k * dz + (1 - walk) * (l ? .1 : -.1) + cr * (l ? .16 : -.16);
      rig.reach(b, V(fx, .095 + ground(fx, fz) + lift, fz - .02), V(0, 0, 1)); rig.place(b + 2); ypr(0, swing ? lerp(.7, -.25, q) * walk : 0, 0, rig.abs[b + 2]);
    }
    arms(run, dz, pitch, rifle, side);
  }
  function arms(run, dz, pitch, rifle, side) {
    const chest = rig.pos[H.chest], sh = rig.abs[H.chest], a = sst(0, 1, aim), carry = rot(V(.09, -.12, .2), sh), pos = carry.lerp(V(.115, .235 - recoil * .01, .2 - recoil * .05), a).add(chest); pos.y += Math.sin(phase * 12.57) * .02 * walk * (1 - a);
    const q = sh.clone().multiply(ypr(-.95 - run * .2, .38 - run * .5, .25)).slerp(ypr(0, -pitch - recoil * .06, 0), a), k = sst(0, 1, hold), idle = Math.sin(t * 1.1) * .008; gp.copy(pos); gq.copy(q);
    const rl = rifle ? s.reload || 0 : 0, up1 = sst(0, .1, rl) * sst(1, .9, rl), G = (x, y, z) => rot(V(x, y, z), q).add(pos), point = s.cheer === 'point';
    if (up1) { q.multiply(ypr(.12 * up1, -.28 * up1, -.5 * up1)); pos.y -= .05 * up1; gp.copy(pos); gq.copy(q); }
    // Where each closed hand sits on the rifle (gun space): right on the small of the stock, left under the fore-end.
    const [along, inward] = PALM[o.model] || PALM.officer, HR = { p: V(0, -.066, -.012), d: V(-.22, -.30, .93), n: V(-1, .10, -.20) }, HL = { p: V(0, -.046, .245), d: V(.80, .30, .52), n: V(-.30, 1, -.05) };
    // Reloading: the left hand takes the magazine down to the belt, brings a fresh one up, then goes back to the fore-end.
    const hip = rig.pos[0], belt = V(-.17, hip.y + .03, hip.z + .15), magW = V(0, -.085, .143), toMag = sst(.08, .2, rl) * sst(.9, .78, rl), toBelt = sst(.24, .4, rl) * sst(.64, .48, rl);
    const wrist = (h, S) => { const d = rot(h.d.clone().normalize(), q), n = rot(h.n.clone(), q); n.sub(d.clone().multiplyScalar(n.dot(d))).normalize(); return { T: G(h.p.x, h.p.y, h.p.z).addScaledVector(d, -along).addScaledVector(n, -inward), d, n }; };
    const R1 = wrist(HR, 1), L1 = wrist(HL, -1), grip = R1.T, fore = L1.T;
    if (toMag > 0) { const m = wrist({ p: magW, d: V(.55, .75, .30), n: V(.75, -.1, -.45) }, -1); fore.lerp(m.T, toMag); L1.d.lerp(m.d, toMag).normalize(); L1.n.lerp(m.n, toMag); if (toBelt > 0) { fore.lerp(belt, toBelt); L1.d.lerp(V(.35, -.85, .35), toBelt).normalize(); L1.n.lerp(V(1, 0, -.2), toBelt); } }
    spare.visible = rl > .2 && rl < .78;
    for (const [b, S, on, off] of [[H.aL, -1, fore, .5], [H.aR, 1, grip, 0]]) {
      const R = S > 0, swing = Math.sin((phase + off) * Math.PI * 2 + .4) * lerp(.15, .3, run) * walk * dz, top = rig.place(b).clone(), free = V(top.x + S * (.075 + run * .03), top.y - .515 + run * .2 + Math.abs(swing) * .12 + idle, top.z + .035 + swing + run * .14 + cr * .12);
      let T = mix(free, on, k), P = mix(V(S * .25, -.1, -1), V(S * (R ? .75 : .35), R ? -.7 : -1, R ? -.35 : -.1), k), dir = mix(V(0, -.96, .28 + swing + run * .9), R ? R1.d : L1.d, k), palm = mix(V(-S, 0, .05), R ? R1.n : L1.n, k);
      if (side && R) { // pistol or torch in the right hand
        const up = s.weapon === 'torch' ? Math.max(.55, a) : a, f = V(0, Math.sin(pitch), Math.cos(pitch)); T = mix(free, V(top.x - .10, top.y + .02 + pitch * .4 - (s.weapon === 'torch' ? .12 : 0), top.z + .46 - recoil * .05), up); P = mix(P, V(.6, -1, -.3), up); dir = mix(dir, f, up); palm = V(-1, 0, .05);
      }
      const ch = point && !R ? 0 : cheer; if (ch > .001) { const w = Math.sin(t * 3 + S) * .02; T.lerp(point ? V(top.x, top.y - .02, top.z + .5) : V(top.x + S * .16, top.y + .36 + w, top.z + .14), ch); P.lerp(V(S, point ? -.8 : -.3, -.3), ch); dir.lerp(point ? V(0, 0, 1) : V(0, 1, .05), ch); palm.lerp(point ? V(-S, -.2, 0) : V(0, 0, 1), ch); }
      if (busy > .001) { // small everyday gestures: talking with a hand, handing things over a counter, picking something up
        const u = t * 1.9 + seed, beat = Math.max(0, Math.sin(t * .8 + seed * 2)); let on = 1, H1;
        if (doing === 'talk') { on = R ? .35 + .65 * beat : beat < .1 ? .55 : 0; H1 = V(top.x + S * (.03 + .05 * Math.sin(u * 1.3)), top.y - .30 + .06 * Math.sin(u * 1.7), top.z + .27 + .04 * Math.cos(u)); dir.lerp(V(-S * .25, .35, .9), busy * on); palm.lerp(V(-S * .5, .8, 0), busy * on); }
        else if (doing === 'serve') { H1 = V(top.x - S * .02 + .07 * Math.sin(u * .8), top.y - .40 + .025 * Math.sin(u * 1.6 + S), top.z + .33 + .05 * Math.cos(u * .9 + S)); dir.lerp(V(-S * .35, -.12, .93), busy); palm.lerp(V(-S * .4, -.9, 0), busy); }
        else { on = R ? 1 : .0; H1 = V(top.x - S * .03, top.y - .20 - .12 * beat, top.z + .28 + .17 * beat); dir.lerp(V(-S * .1, -.15, 1), busy * on); palm.lerp(V(-S * .8, -.5, 0), busy * on); }
        T.lerp(H1, busy * on); P.lerp(V(S * .55, -1, -.35), busy * on);
      }
      rig.reach(b, T, P); rig.grasp(b + 2, dir, palm);
      if (side && R) { const d = facing(dir.clone(), V(0, 1, .01)); gq.copy(d); gp.copy(rig.place(b + 2)).addScaledVector(dir.clone().normalize(), along).addScaledVector(palm.clone().normalize(), inward).add(rot(s.weapon === 'pistol' ? V(0, .018, .008) : V(0, 0, 0), d)); }
      if (!R && spare.visible) { const d = dir.clone().normalize(), n = palm.clone().normalize(); spare.position.copy(rig.place(b + 2)).addScaledVector(d, along).addScaledVector(n, inward); spare.position.x *= -1; spare.quaternion.set(q.x, -q.y, -q.z, q.w); }
    }
  }
  // Closes a hand round a bar: `at` is a point on it, `bar` its direction, `d` where the knuckles point, `n` where the palm faces.
  function clasp(b, at, bar, d, n, pole) {
    const [along, inward] = o.model === 'officer' ? [.070, .046] : PALM[o.model] || PALM.officer; d.addScaledVector(bar, -d.dot(bar)).normalize(); n.addScaledVector(bar, -n.dot(bar)).addScaledVector(d, -n.dot(d)).normalize();
    rig.reach(b, at.clone().divideScalar(size).addScaledVector(d, -along).addScaledVector(n, -inward), pole); rig.grasp(b + 2, d, n);
  }
  function sit() {
    const kind = s.seated, bike = kind === 'bike', seat = root.parent?.userData || s, st = -(seat.steer ?? s.steer ?? 0); // steering counts right as positive here
    gp.set(.3, .3, .3); gq.identity(); if (kind === 'scooter') return scoot(st); if (kind === 'chair' || kind === 'cycle') return kind === 'chair' ? rest_() : pedal(st, seat.crank ?? s.crank ?? 0);
    const up = bike && s.upright; // sits straighter and farther back while the player looks through his eyes, so the handlebar is in front and not under the chin
    rig.pos[0].set(0, .08, up ? -.1 : 0); ypr(bike ? st * .12 : 0, bike ? up ? .06 : .25 : -.18, 0, rig.abs[0]); rig.turn(H.spine, bike ? up ? .05 : .24 : .02, bike ? st * .2 : 0); rig.turn(H.chest, bike ? up ? .04 : .14 : .05, bike ? st * .28 : 0); rig.turn(H.head, bike ? -.5 : .08, bike ? -st * .15 : st * .5);
    for (const [b, x] of [[H.tL, -1], [H.tR, 1]]) { rig.reach(b, bike ? V(x * .19, -.46, .06) : V(x * .13, -.17, .62), bike ? V(x * .35, .3, 1) : V(0, 1, .6)); rig.place(b + 2); ypr(0, bike ? 0 : -.5, 0, rig.abs[b + 2]); }
    for (const [b, x] of [[H.aL, -1], [H.aR, 1]]) {
      if (bike) { // both grips turn with the fork
        const turn = v => v.applyAxisAngle(FORK_AXIS, st), at = turn(V(x * .345, .464, .230).sub(FORK)).add(FORK).sub(BIKE_SEAT);
        clasp(b, at, turn(V(x * .989, .01, -.148)), turn(V(0, -.32, .95)), turn(V(0, -.95, -.32)), V(x, -.35, -.3));
      } else { // hands at ten to three; they go round with the rim, then let it slide through
        const u = x * 1.30 + clamp(st * 2.2, -.85, .85), r = V(Math.sin(u), 0, 0).addScaledVector(RIM_UP, Math.cos(u)), t = V(Math.cos(u), 0, 0).addScaledVector(RIM_UP, -Math.sin(u));
        clasp(b, RIM.clone().addScaledVector(r, .2075), t, r.clone().multiplyScalar(-.42).addScaledVector(RIM_AXIS, -.9), r.clone().multiplyScalar(-.9).addScaledVector(RIM_AXIS, .42), V(x * .8, -.8, -.4));
      }
    }
  }
  // In the water. The root is the line of the surface at the body: k = 0 treads water upright, k = 1 swims flat, pitched up or down.
  function swim({ prone: k, pitch, t: q, under }) {
    const a = q * Math.PI * 2, x0 = lerp(.10, 1.42 - pitch, k), roll = under ? 0 : -Math.sin(a) * .32 * k, F = (v, b = 0) => v.applyQuaternion(rig.abs[b]); walk = aim = 0; hold = 0;
    rig.pos[0].set(0, lerp(-.40 + Math.sin(a) * .02, .05, k), lerp(0, -.35 * Math.cos(pitch), k)); if (k > .01) rig.pos[0].y -= Math.sin(pitch) * .35 * k; rig.abs[0].copy(ypr(0, x0, 0)).multiply(ypr(roll, 0, 0, new THREE.Quaternion()));
    rig.turn(H.spine, lerp(.04, -.06, k), roll * .3); rig.turn(H.chest, lerp(.04, -.08, k), roll * .4); rig.turn(H.head, lerp(-.05, -.75 + (under ? .35 : 0), k), -roll);
    for (const [b, S] of [[H.tL, -1], [H.tR, 1]]) {
      const kick = Math.sin(a * (under ? 1 : 3) + (under ? 0 : S * 1.57)), e = a + (S > 0 ? 0 : Math.PI), hip = rig.place(b).clone(), up = V(S * (.10 + .09 * Math.sin(e)), -.70 + .08 * Math.cos(e * 1), .12 + .16 * Math.cos(e)), flat = V(S * .03, -.84, kick * (under ? .10 : .13) + .02);
      rig.reach(b, hip.add(F(up.lerp(flat, k))), F(V(S * .15 * (1 - k), .1, 1))); rig.place(b + 2); rig.abs[b + 2].copy(rig.abs[b + 1]).multiply(ypr(0, lerp(.35, 1.05, k), 0, new THREE.Quaternion()));
    }
    for (const [b, S] of [[H.aL, -1], [H.aR, 1]]) {
      const e = a + (S > 0 ? 0 : Math.PI), sh = rig.place(b).clone(); let crawl, pole;
      if (under) { const g = (q % 1), out = sst(.35, .62, g) * sst(1, .74, g), pull = sst(.5, .74, g) * sst(1, .8, g); crawl = V(S * (-.08 + .46 * out), .50 - .42 * out - .26 * pull, .05 + .16 * pull); pole = V(S, -.2, -.2); }
      else { const f = Math.cos(e), u = -Math.sin(e); // front crawl: back through the water, forward over it (u > 0)
        crawl = V(S * (.05 + .10 * Math.max(0, u)), f * .47 + .03, u > 0 ? -u * .30 : -u * .36); pole = V(S * .9, .1, u > 0 ? -1 : .1); }
      const tread = V(S * (.24 + .10 * Math.sin(a * 1.3)), -.22 + .03 * Math.sin(a * 2.6), .28), T = sh.add(F(tread.lerp(crawl, k), H.chest)); rig.reach(b, T, F(V(S * .6, -.7, -.4).lerp(pole, k), H.chest)); const d = rig.place(b + 2).clone().sub(rig.pos[b + 1]).normalize(); rig.grasp(b + 2, d, F(V(0, lerp(-1, -.35, k), lerp(0, 1, k)), H.chest));
    }
    gp.set(.3, .3, .3); gq.identity();
  }
  // On a chair or a step: hands on the thighs, looking about now and then.
  function rest_() {
    const br = Math.sin(t * 1.5) * .01, look = Math.sin(t * .31 + seed) * Math.sin(t * .13 + seed * 2) * .7; rig.pos[0].set(0, .09, 0); ypr(0, -.1, 0, rig.abs[0]); rig.turn(H.spine, .1 + br); rig.turn(H.chest, .06); rig.turn(H.head, .02, look);
    for (const [b, x] of [[H.tL, -1], [H.tR, 1]]) { rig.reach(b, V(x * .13, -.335 / size, .40), V(0, 1, .7)); rig.place(b + 2); ypr(0, 0, 0, rig.abs[b + 2]); }
    for (const [b, x] of [[H.aL, -1], [H.aR, 1]]) { rig.reach(b, V(x * .15, .19, .24), V(x, -.5, -.5)); rig.grasp(b + 2, V(-x * .25, -.25, .93), V(0, -1, -.1)); }
  }
  // Riding a bicycle: feet go round with the pedals.
  // On a scooter: upright, both feet on the floorboard, hands on the bar.
  function scoot(st) {
    rig.pos[0].set(0, .08, -.02); ypr(0, -.04, 0, rig.abs[0]); rig.turn(H.spine, .05, st * .1, Math.sin(t * 1.4) * .01); rig.turn(H.chest, .05, st * .15); rig.turn(H.head, -.05, st * .5);
    for (const [b, x] of [[H.tL, -1], [H.tR, 1]]) { rig.reach(b, V(x * .115, -.375, .33).divideScalar(size), V(x * .16, .6, 1)); rig.place(b + 2); ypr(0, 0, 0, rig.abs[b + 2]); }
    for (const [b, x] of [[H.aL, -1], [H.aR, 1]]) { const Y = V(0, 1, 0), p = V(x * SCOOT.grip.x, SCOOT.grip.y, SCOOT.grip.z - SCOOT.head).applyAxisAngle(Y, st); p.z += SCOOT.head; clasp(b, p, V(x, 0, -.3).applyAxisAngle(Y, st), V(0, -.35, .94).applyAxisAngle(Y, st), V(0, -.94, -.35), V(x * .7, -.7, -.4)); }
  }
  function pedal(st, crank) {
    rig.pos[0].set(0, .07, 0); ypr(0, .12, 0, rig.abs[0]); rig.turn(H.spine, .14, st * .15, Math.sin(crank) * .02); rig.turn(H.chest, .08, st * .2); rig.turn(H.head, -.28, st * .4);
    for (const [b, x] of [[H.tL, -1], [H.tR, 1]]) { const a = crank + (x > 0 ? 0 : Math.PI), y = CYCLE.crank.y + Math.cos(a) * CYCLE.arm + .115, z = CYCLE.crank.z + Math.sin(a) * CYCLE.arm - .07; rig.reach(b, V(x * .115, y, z).divideScalar(size), V(x * .12, .5, 1)); rig.place(b + 2); ypr(0, .12 - Math.sin(a) * .15, 0, rig.abs[b + 2]); }
    for (const [b, x] of [[H.aL, -1], [H.aR, 1]]) { const p = V(x * CYCLE.grip.x, CYCLE.grip.y, CYCLE.grip.z - CYCLE.head).applyAxisAngle(V(0, 1, 0), st); p.z += CYCLE.head; clasp(b, p, V(x * .45, 0, -.9).applyAxisAngle(V(0, 1, 0), st), V(-x * .5, -.45, .7), V(-x * .5, -.8, -.2), V(x, -.6, -.5)); }
  }
  function fall() {
    const k = sst(0, .7, down); rig.pos[0].set(0, lerp(.95, .13, k), -.45 * k); ypr(.2 * k, -1.5 * k, .12 * k, rig.abs[0]); const m = k * (1 - k) * 4;
    rig.turn(1, -.05 * k); rig.turn(2, .02, .1 * k); rig.turn(3, .1 * k, .5 * k); rig.turn(10, -.25 * k - .5 * m, 0, -.12 * k); rig.turn(11, .5 * k); rig.turn(12, .2 * k); rig.turn(13, .05 * k - .4 * m, 0, .18 * k); rig.turn(14, .18 * k); rig.turn(15, .2 * k);
    rig.turn(4, -.2, 0, -.9 * k); rig.turn(5, -.5 * k); rig.turn(6, 0); rig.turn(7, -.3, 0, 1.2 * k); rig.turn(8, -.3 * k); rig.turn(9, 0); gp.set(lerp(.15, .75, k), lerp(1.1, .06, k), lerp(.2, -.6, k)); ypr(.8, 0, 1.5 * k, gq);
  }
  function pose(dt) {
    t += dt; recoil = Math.max(0, recoil - dt * 5);
    if (s.weapon !== cur) { for (const k in held) held[k].visible = false; cur = s.weapon; if (cur) { if (!held[cur]) { held[cur] = weaponMesh(cur); if (cur === 'rifle') held[cur].position.set(-GUN_OFF.x, GUN_OFF.y, GUN_OFF.z); gun.add(held[cur]); } held[cur].visible = true; } }
    if (s.dead) { down = fresh ? 9 : Math.max(0, down) + dt; fall(); } else { down = -1; s.swim ? swim(s.swim) : s.seated ? sit() : stand(dt); }
    // Mirror into this engine's axes.
    for (let i = 0; i < 16; i++) { const p = rig.pos[i], q = rig.abs[i]; bones[i].position.set(-p.x, p.y, p.z); bones[i].quaternion.set(q.x, -q.y, -q.z, q.w); }
    gun.position.set(-gp.x, gp.y, gp.z); gun.quaternion.set(gq.x, -gq.y, -gq.z, gq.w); gun.visible = !!cur;
    if (cur) { const h = held[cur]; muzzle.position.copy(WP.copy(h.userData.muzzle).add(h.position).applyQuaternion(gun.quaternion).add(gun.position)).multiplyScalar(size); muzzle.quaternion.copy(gun.quaternion); h.userData.tick?.(t, dt); } else { muzzle.position.set(-.1, 1.35 * size, .5); muzzle.quaternion.identity(); }
    if (s.seated || s.dead || cur !== 'rifle') spare.visible = false;
    const fist = !s.dead && (s.seated === 'bike' || s.seated === 'jeep' || s.seated === 'cycle' || s.seated === 'scooter') ? 1 : 0; for (const l of lod.levels) if (l.object.morphTargetInfluences) l.object.morphTargetInfluences[0] = fist;
    if (wet) wet.userData.wet.value.set(s.wetY / size, s.wet);
    if (dt > 0) fresh = false;
  }
  // The officer's costumes (costumes.js): only the clothes change, the pose and what is held stay.
  const plain = lod.levels.map(l => [l.object.geometry, l.object.material]); let worn = 'uniform';
  function wear(id) {
    id = COSTUMES[id]?.[0] || id; if (role !== 'officer' || id === worn) return; worn = id;
    lod.levels.forEach((l, i) => { const c = id === 'uniform' ? { geo: plain[i][0], mat: plain[i][1] } : costume(id, i ? 'officer_light' : 'officer', o.skin, wet.userData.wet, closeHands); l.object.geometry = c.geo; l.object.material = c.mat; l.object.updateMorphTargets(); });
  }
  const api = { root, muzzle, wear, get worn() { return worn; }, get state() { return s; }, head: bones[H.head], height: 1.78 * size, outfit: o, woman: common ? ['saree', 'salwar', 'young', 'elder'].includes(o.model) : !!o.fem, set(n) { Object.assign(s, n); if (n.fire) { recoil = 1; s.fire = false; } }, update(dt) { pose(Math.min(dt, .1)); }, dispose() { skel.dispose(); root.removeFromParent(); } };
  pose(0); return api;
}
