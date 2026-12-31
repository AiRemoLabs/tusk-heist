// Time of day. In free roam morning, day, evening and night follow one another by themselves; missions keep the time their story needs.
export const TIMES = [['auto', 'Automatic'], ['dawn', 'Morning'], ['day', 'Day'], ['golden', 'Evening'], ['night', 'Night']];
export const SPEEDS = [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']];
const PARTS = [['dawn', 110], ['day', 150], ['golden', 90], ['dusk', 60], ['night', 150]], RATE = { slow: 0.5, normal: 1, fast: 3 }, LAMPS = { night: 1, dusk: 0.8, dawn: 0.35, golden: 0.1, day: 0 };
export class DayTime {
  constructor(G) {
    this.G = G; this.t = 0; this.lamp = this.a = this.b = 0; this.k = 1; this.dur = 0; this.seen = '';
    G.setTime = (p, s = 0) => { G.preset = p; G.world.pipeline.setTime(p, s); this.a = this.lamp; this.b = LAMPS[p] ?? 0; this.k = 0; this.dur = s; if (!s) this.lamps(1); };
  }
  lamps(k) { this.k = k; this.lamp = this.a + (this.b - this.a) * k; this.G.world.settlements?.setNight?.(this.lamp); }
  update(dt) {
    const { G } = this; if (this.k < 1) this.lamps(Math.min(1, this.k + dt / Math.max(this.dur, 0.01)));
    const v = G.player.vehicle, dark = G.ctx.sun.night > 0.35; if (v && dark !== this.dark && !v.ai) v.lights = v.wantLights ?? dark; this.dark = dark; // headlights come on at nightfall
    if (G.missions.cur || G.mode !== 'play' || G.cut.active) { this.seen = ''; return; }
    const set = G.settings.time, rate = RATE[G.settings.timeSpeed] || 1;
    if (set !== 'auto') { if (G.preset !== set) G.setTime(set, this.seen === set || !this.seen ? 0 : 4); this.seen = set; return; }
    if (this.seen !== G.preset) { this.seen = G.preset; this.t = 0; } // a new part of the day, or free roam has just begun
    const i = Math.max(0, PARTS.findIndex(p => p[0] === G.preset)); this.t += dt * rate; if (this.t < PARTS[i][1]) return;
    const next = PARTS[(i + 1) % PARTS.length]; G.setTime(next[0], next[1] * 0.6 / rate); this.seen = next[0]; this.t = 0; // the light changes slowly, over more than half of the new part
  }
}
