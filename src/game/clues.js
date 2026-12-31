// Evidence, snares, tracks and other small things the officer can interact with.
import * as THREE from 'three';
import { dist } from './util.js';
const std = (c, r = 0.8, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
let MATS; const mats = () => MATS ??= { brass: std(0x9a7430, 0.35, 1), steel: std(0x77766f, 0.45, 0.9), rope: std(0x8a7450, 1), wood: std(0x5a4128, 0.9), paper: std(0xcfc4a4, 0.9), cloth: std(0x4b4a34, 1), dark: std(0x1c1b18, 0.7), leaf: std(0x9a5a20, 0.9), flower: std(0xd8791c, 0.8), print: new THREE.MeshStandardMaterial({ color: 0x1c120b, roughness: 1, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }) };
const M = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; return o; };
const PROPS = {
  casing(g, m) { for (let i = 0; i < 6; i++) g.add(M(new THREE.CylinderGeometry(0.007, 0.008, 0.055, 8), m.brass, Math.sin(i * 2.4) * 0.12 * i ** 0.5, 0.015, Math.cos(i * 2.4) * 0.12 * i ** 0.5, 1.5, 0, i)); },
  snare(g, m) { for (const s of [-1, 1]) g.add(M(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 7), m.wood, s * 0.75, 0.4, 0, 0, 0, s * 0.12)); g.add(M(new THREE.TorusGeometry(0.48, 0.011, 6, 40), m.steel, 0, 0.56, 0), M(new THREE.CylinderGeometry(0.009, 0.009, 1.5, 6), m.steel, 0, 0.84, 0, 0, 0, Math.PI / 2)); },
  bag(g, m) { g.add(M(new THREE.CapsuleGeometry(0.17, 0.4, 4, 12), m.cloth, 0, 0.16, 0, 0, 0, Math.PI / 2), M(new THREE.TorusGeometry(0.14, 0.014, 6, 16, 3.1), m.dark, 0, 0.27, 0)); },
  ledger(g, m) { g.add(M(new THREE.BoxGeometry(0.24, 0.035, 0.32), m.dark, 0, 0.75, 0, 0, 0.3), M(new THREE.BoxGeometry(0.44, 0.004, 0.58), m.paper, 0.05, 0.725, 0.05, 0, -0.2), M(new THREE.BoxGeometry(0.9, 0.05, 0.7), m.wood, 0, 0.69, 0)); for (const x of [-0.38, 0.38]) for (const z of [-0.28, 0.28]) g.add(M(new THREE.BoxGeometry(0.05, 0.68, 0.05), m.wood, x, 0.34, z)); },
  tarp(g, m) { const t = M(new THREE.SphereGeometry(1, 20, 12), m.cloth, 0, 0.05, 0); t.scale.set(1.5, 0.45, 0.85); g.add(t); for (let i = 0; i < 4; i++) g.add(M(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), m.wood, i & 1 ? 1.4 : -1.4, 0.1, i & 2 ? 0.8 : -0.8, 0.3)); },
  prints(g, m) { for (let i = 0; i < 6; i++) g.add(M(new THREE.CircleGeometry(0.1, 14), m.print, (i & 1 ? 0.16 : -0.16), 0.03, i * 0.62 - 1.6, -Math.PI / 2)); g.children.forEach(c => { c.scale.y = 1.5; c.castShadow = false; }); },
  bigprints(g, m) { for (let i = 0; i < 6; i++) { const c = M(new THREE.CircleGeometry(0.21, 18), m.print, (i & 1 ? 0.45 : -0.45), 0.03, i * 1.1 - 2.8, -Math.PI / 2); c.castShadow = false; g.add(c); } },
  tyre(g, m) { for (const x of [-0.72, 0.72]) for (let i = 0; i < 14; i++) { const c = M(new THREE.PlaneGeometry(0.2, 0.12), m.print, x, 0.03, i * 0.24 - 1.7, -Math.PI / 2); c.castShadow = false; g.add(c); } },
  flowers(g, m) { for (let i = 0; i < 26; i++) g.add(M(new THREE.SphereGeometry(0.035, 7, 5), m.flower, Math.sin(i * 2.4) * 0.075 * i ** 0.5, 0.03, Math.cos(i * 2.4) * 0.075 * i ** 0.5)); },
  radio(g, m) { g.add(M(new THREE.BoxGeometry(0.34, 0.24, 0.12), m.dark, 0, 0.12, 0), M(new THREE.CylinderGeometry(0.005, 0.005, 0.7, 5), m.steel, 0.13, 0.55, 0)); },
  none() {},
};
export class Clues {
  constructor(G) { this.G = G; this.list = []; }
  add(kind, x, z, { label, verb = 'Examine', time = 1.6, done, rot = 0, marker = true, range = 2.3, tag = '', keep = false, spot = true } = {}) {
    const root = new THREE.Group(); PROPS[kind](root, mats()); const y = this.G.ground.heightAt(x, z); root.position.set(x, y, z);
    // Flat marks lie along the slope.
    root.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.G.ground.normalAt(x, z, y, new THREE.Vector3())); root.rotateY(rot); root.traverse(o => o.layers.set(1)); this.G.ctx.scene.add(root);
    const c = { kind, root, pos: root.position, label, verb, time, cb: done, done: false, marker, range, tag, keep, spot }; this.list.push(c); return c;
  }
  // A line of elephant or boot prints from one place to another.
  trail(kind, pts, gap = 9) { const { samplePath } = this.G.ctx.layout, p = samplePath(pts, gap); for (let i = 0; i < p.length - 1; i++) this.add(kind, p[i][0], p[i][1], { label: 'Tracks', spot: false, verb: null, rot: Math.atan2(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) }); }
  nearest(pos) { let b = null, bd = 9; for (const c of this.list) { if (c.done || !c.verb) continue; const d = dist(c.pos, pos); if (d < c.range && d < bd) { bd = d; b = c; } } return b; }
  use(c) { this.G.player.begin(c.verb + '…', c.time, () => { c.done = true; if (!c.keep) c.root.visible = c.kind !== 'snare' ? c.root.visible : false; this.G.audio.ui(1); if (c.kind === 'snare') { this.G.save.stats.snares++; this.G.persist(); } c.cb?.(c); this.G.emit('clue', { c }); }); }
  left(tag) { return this.list.filter(c => c.tag === tag && !c.done).length; }
  clear() { for (const c of this.list) { c.root.traverse(o => o.geometry?.dispose()); c.root.removeFromParent(); } this.list = []; }
}
