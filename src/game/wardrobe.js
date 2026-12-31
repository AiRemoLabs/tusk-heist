// The officer's clothes: ] puts on the next costume and [ the previous one. Fresh clothes are dry.
import { COSTUMES } from '../actors/costumes.js';
export { COSTUMES };
export class Wardrobe {
  constructor(G) { this.G = G; this.on = null; }
  get id() { return this.G.settings.costume; }
  frame() {
    const { G } = this, i = G.input, step = i.hit('BracketRight') ? 1 : i.hit('BracketLeft') ? -1 : 0;
    if (step && !G.cut.active && !G.player.dead) { const k = COSTUMES.findIndex(c => c[0] === this.id), c = COSTUMES[(k + step + COSTUMES.length) % COSTUMES.length]; G.setSetting('costume', c[0]); G.hud.toast(c[1], 1.6); G.audio.whoosh(); }
    if (this.on !== this.id) { if (this.on) G.player.dry(); this.on = this.id; G.player.actor.wear(this.id); }
  }
  // Makes every costume during loading, so changing never stutters.
  warm() { const { G } = this, { renderer, camera, scene } = G.ctx, a = G.player.actor; for (const [id] of COSTUMES) { a.wear(id); renderer.compile(a.root, camera, scene); } a.wear(this.on || 'uniform'); }
}
