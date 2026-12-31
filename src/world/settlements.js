// Settlements: village, farms, town, camps, bridge, gate and road furniture. See docs/ARCHITECTURE.md [settlements].
import { chats, pavementRounds, teaFolk, teaSeats } from './buildings/folk.js';
import * as THREE from 'three';
import { village, town, planSpawns, BRIDGE } from './buildings/plan.js';
import { bakeSurfaces, createMaterials } from './buildings/materials.js';
import { createSigns } from './buildings/signs.js';
import { Builder } from './buildings/kit.js';
import * as mod from './buildings/areas.js';

const N_LIGHTS = 5;
export async function createSettlements(ctx) {
  const t0 = performance.now(), { terrain, colliders, renderer, camera } = ctx, object = new THREE.Group(); object.name = 'settlements';
  const H = (x, z) => terrain.heightAt(x, z), surf = bakeSurfaces(renderer), signs = createSigns(), mats = createMaterials(surf, signs.tex);
  const shadeMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); // casts the shadow of a block whose detail stands too far away to need it
  const chunks = [], lights = [], fires = [], smokes = [], updates = [];
  // opt: dist = cull distance from the bounding box, decal, shadow
  const add = (b, { dist = 700, decal = false, shadow = true, layer = 0, order = 1, far = null, farDist = 1400, shadeDist = 0 } = {}) => {
    if (!b.ni) return null; const m = new THREE.Mesh(b.geometry(), decal ? mats.decal : mats.solid); m.name = b.name; m.castShadow = shadow && !decal; m.receiveShadow = true; m.layers.set(layer); m.matrixAutoUpdate = false; m.renderOrder = decal ? order : 0;
    object.add(m); const c = { m, dist, box: m.geometry.boundingBox, tris: b.tris }; chunks.push(c); if (far && far.ni) { const f = new THREE.Mesh(far.geometry(), mats.solid); f.name = far.name; f.receiveShadow = true; f.matrixAutoUpdate = false; f.visible = false; object.add(f); c.far = f; c.farDist = farDist; if (shadeDist) { const s = c.shade = new THREE.Mesh(f.geometry, shadeMat); s.name = far.name + '-shade'; s.castShadow = true; s.matrixAutoUpdate = false; s.visible = false; object.add(s); c.shadeDist = shadeDist; } } return m;
  };
  const X = { ctx, H, colliders, lights, fires, smokes, signs, add, Builder, object, mats, updates, y0: 0, folk: { inside: [], outside: [], rounds: pavementRounds(), seats: teaSeats(H) },
    // paved or flooded ground: an inert (off) collider that only tells the grass to stay away
    pave: (x, z, hx, hz, rot = 0) => { colliders.addBox(x, z, hx, hz, rot, -999, -998, 'paving').off = true; } };
  for (const f of Object.values(mod.areas)) { f(X); await 0; }

  // ---- pooled point lights: the nearest lamps get a real light
  const pool = []; for (let i = 0; i < N_LIGHTS; i++) { const l = new THREE.PointLight(0xffffff, 0, 16, 1.8); l.castShadow = false; l.userData = { s: null, k: 0 }; object.add(l); pool.push(l); }
  const cam = new THREE.Vector3(); let night = 0, tick = 0, want = [];
  function update(dt = .016) {
    cam.setFromMatrixPosition(camera.matrixWorld); const t = mats.uniforms.uT.value += dt;
    for (const c of chunks) { const d = c.box.distanceToPoint(cam); c.m.visible = d < c.dist; if (c.far) c.far.visible = d >= c.dist && d < c.farDist; if (c.shade) { const s = d >= c.shadeDist; c.m.castShadow = !s; c.shade.visible = s && d < 260; } }
    if (tick++ % 12 === 0) { const e = camera.matrixWorld.elements, d = s => { const dx = s.x - cam.x, dy = s.y - cam.y, dz = s.z - cam.z, r = Math.hypot(dx, dy, dz); return r + (dx * -e[8] + dz * -e[10] < 0 ? r * .6 + 4 : 0); }; for (const s of lights) s.d = d(s) / Math.sqrt(s.power); want = lights.filter(s => (s.always || night > .02) && s.d < 90).sort((a, b) => a.d - b.d).slice(0, N_LIGHTS); }
    for (const l of pool) {
      const u = l.userData; const keep = u.s && want.includes(u.s); u.k = Math.max(0, Math.min(1, u.k + (keep ? dt : -dt) * 3));
      if (!keep && u.k <= 0) { u.s = want.find(s => !pool.some(p => p.userData.s === s)) || null; if (u.s) { l.position.set(u.s.x, u.s.y, u.s.z); l.color.setRGB(...u.s.color); l.distance = u.s.range || 18; } }
      l.intensity = u.s ? u.k * u.s.power * 14 * (u.s.always ? .35 + .65 * night : night) * (u.s.fire ? .8 + .2 * Math.sin(t * 11 + u.s.x) * Math.sin(t * 7.3) + .1 * Math.sin(t * 23) : 1) : 0;
    }
    for (const f of updates) f(dt, cam, t);
  }
  const setNight = v => { const lit = night > .02; night = Math.max(0, Math.min(1, v)); mats.uniforms.uNight.value = night; if (lit !== night > .02) tick = 0; };
  setNight(ctx.sun?.night || 0); update(0); ctx.scene.add(object);
  const B = BRIDGE, spawns = planSpawns(); X.folk.inside.push(...teaFolk(H)); X.folk.outside.push(...chats()); for (const k in spawns) if (!['crates', 'cropRows', 'grove', 'sitters', 'rounds', 'long'].includes(k)) for (const s of spawns[k]) for (let i = 0; i < 24; i++) { const a = i * 2.4, d = i * .12, q = { x: s.x + Math.cos(a) * d, z: s.z + Math.sin(a) * d }; if (!colliders.resolve(q, .42, H(q.x, q.z))) { s.x = q.x; s.z = q.z; break; } }   // nearest spot clear of props
  spawns.market = X.folk;
  return { object, spawns, update, setNight, trample: X.trample || (() => 0), cropsFlattened: X.cropsFlattened || (() => 0), deckHeightAt: (x, z) => Math.abs(x - B.x) < B.width / 2 && Math.abs(z - B.z) < B.length / 2 + 3 ? (X.deckY ? X.deckY(x, z) : B.y) : null, lights, chunks, loadMs: performance.now() - t0 };
}
