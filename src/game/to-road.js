// The R key: puts the officer, or the vehicle he drives, on the nearest clear point of a road, track or street.
import { dist, wrap } from './util.js';

const HOLD = 0.45; // with the rifle in hand a tap reloads, so there R must be held this long
export class ToRoad {
  constructor(G) { this.G = G; this.held = 0; this.done = false; }
  clear(x, z, car) { // nothing solid, no water and nobody in the way
    const { G } = this, me = G.player.vehicle, y = G.ground.heightAt(x, z), gap = car ? 3.4 : 1.2, free = (o, r) => dist(o, { x, z }) > r;
    return !G.colliders.resolve({ x, z }, car ? 1.3 : 0.45, y + 0.3, 1.5) && G.ground.depthAt(x, z) < 0.3 && G.vehicles.list.every(v => v === me || free(v.root.position, gap + 2)) && G.people.list.every(n => free(n.pos, gap)) && G.herd.all.every(e => free(e.pos, gap + 3));
  }
  go() {
    const { G } = this, p = G.player, v = p.vehicle, at = v ? v.body.pos : p.pos, spots = G.nav.points(at.x, at.z), near = spots[0], stuck = G.vehicles.stuck;
    if (near.d < near.width / 2 && !stuck && (!v || Math.abs(v.body.speed) > 3)) { G.hud.toast('You are on the road', 1.6); return; }
    const s = spots.find(q => this.clear(q.x, q.z, !!v)) || near, face = v ? v.body.heading : p.heading, h = Math.abs(wrap(s.h - face)) > Math.PI / 2 ? wrap(s.h + Math.PI) : s.h; // along the road, the way he was facing
    if (v) { v.body.place(s.x, s.z, h); G.vehicles.sync(v, 1); G.cam.snap(h); } else { p.cancel(); if (p.reloading > 0) p.cancelReload(); p.teleport(s.x, s.z, h); }
    G.hud.toast('Back on the road', 1.6); G.emit('recover', {});
  }
  update(dt) {
    const { input: i, player: p } = this.G;
    if (!p.vehicle && p.item === 'rifle') { if (!i.down('KeyR')) { this.held = 0; this.done = false; } else if (!this.done && (this.held += dt) > HOLD) { this.done = true; this.go(); } }
    else { this.held = 0; this.done = true; if (i.hit('KeyR')) this.go(); }
  }
}
