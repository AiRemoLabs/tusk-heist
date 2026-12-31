// Background music. The player picks a tune in the settings (tunes.js); chenda-style drums join in when a mission gets tense.
// `old` is the first score: a drone with a wandering flute.
import { TUNES, renderNote } from './tunes.js';
const SCALE = [0, 2, 3, 7, 9, 12, 14, 15]; // a pentatonic-leaning mode on D
export class Music {
  constructor(A) {
    this.A = A; const c = A.c; this.level = 0; this.target = 0; this.mood = 'calm'; this.vol = 0.6; this.out = A.gain(0.33, A.master); this.notes = new Map(); this.bus = null; this.id = 'off'; this.wet = A.gain(0.5, A.echoIn); this.out.connect(this.wet);
    this.drone = A.gain(0, this.out); const lp = this.lp = A.filter('lowpass', 420, 1); lp.connect(this.drone); for (const [f, v, d] of [[73.4, 0.3, -4], [73.4, 0.3, 5], [110, 0.17, 0], [146.8, 0.1, 6]]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; o.connect(A.gain(v, lp)); o.start(); } this.step = 0; this.next = c.currentTime + 0.3; this.phrase = 0;
  }
  volume(v) { this.vol = v; this.A.set(this.out.gain, 0.55 * v, 0.05); }
  // Changes the tune: the old one fades out, the new one starts at once from its beginning.
  use(id) {
    if (id === this.id) return; this.id = id; const A = this.A, c = A.c, old = this.bus; if (old) { A.set(old.gain, 0, 0.12); setTimeout(() => old.disconnect(), 1500); }
    this.tune = TUNES[id]; this.bus = this.tune ? A.gain(this.tune.vol, this.out) : null; this.bar = 0; this.pos = 0; this.at = c.currentTime + 0.15; this.step = 0; for (const [kind, lo, hi] of this.tune?.uses || []) for (let m = lo; m <= hi; m++) this.buffer(kind, m);
  }
  // One recorded note serves five neighbouring pitches.
  buffer(kind, midi) { const base = Math.round(midi / 5) * 5, k = kind + base; let n = this.notes.get(k); if (!n) { const { data, hz } = renderNote(kind, 440 * 2 ** ((base - 69) / 12), this.A.c.sampleRate), b = this.A.c.createBuffer(1, data.length, this.A.c.sampleRate); b.getChannelData(0).set(data); this.notes.set(k, n = { b, hz }); } return n; }
  note(kind, midi, t, v, len, pan = 0) {
    const c = this.A.c, { b, hz } = this.buffer(kind, midi), s = c.createBufferSource(), g = this.A.gain(0), p = c.createStereoPanner(); s.buffer = b; s.playbackRate.value = 440 * 2 ** ((midi - 69) / 12) / hz; v *= 0.88 + Math.random() * 0.12; const pad = kind === 'pad', a = pad ? 1.3 : kind === 'flute' ? 0.09 : 0.002, off = pad ? 1.6 : 0.25, end = Math.min(len, b.duration / s.playbackRate.value - off - 0.05);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + Math.max(a, end)); g.gain.linearRampToValueAtTime(0, t + Math.max(a, end) + off); p.pan.value = pan; s.connect(g).connect(p).connect(this.bus); s.start(t); s.stop(t + Math.max(a, end) + off + 0.05);
  }
  // Writes the tune up to the time `until`. After each round it rests for a few bars.
  write(until) {
    const T = this.tune, d = 60 / T.bpm / 4; if (this.at < this.A.c.currentTime) this.at = this.A.c.currentTime + 0.05;
    while (this.at < until) { const s = this.pos % T.steps, b = Math.floor(this.pos / T.steps) % (T.bars + T.rest), t = this.at + (T.swing && s % 4 === 2 ? d * T.swing : 0); if (b < T.bars) T.play(s, b, (kind, m, v, len = 2, pan = 0) => this.note(kind, m, t + Math.random() * 0.008, v, len * d * 4, pan), d); this.pos++; this.at += d; }
  }
  set(mood, level) { this.mood = mood; this.target = level; }
  drum(t, f, v, slap) { const A = this.A, at = Math.max(0, t - A.c.currentTime); A.tone(this.out, { f, f2: f * 0.5, d: slap ? 0.1 : 0.28, v, at }); A.noise(this.out, { f: slap ? 2300 : 500, d: slap ? 0.05 : 0.03, v: v * (slap ? 0.6 : 0.3), at }); }
  flute(t, n, len, v) { const A = this.A, c = A.c, o = c.createOscillator(), g = A.gain(0, this.out), vb = c.createOscillator(), vg = A.gain(4), f = 293.7 * 2 ** (n / 12); o.type = 'triangle'; o.frequency.setValueAtTime(f * 0.97, t); o.frequency.linearRampToValueAtTime(f, t + 0.12); vb.frequency.value = 5; vb.connect(vg).connect(o.frequency); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.18); g.gain.setTargetAtTime(0, t + len * 0.7, len * 0.2); o.connect(g); for (const x of [o, vb]) { x.start(t); x.stop(t + len * 1.8); } }
  update(dt) {
    const A = this.A, c = A.c; this.level += (this.target - this.level) * (1 - Math.exp(-0.7 * dt)); const L = this.level, old = this.id === 'old'; if (this.tune && c.state === 'running') { A.set(this.bus.gain, this.mood === 'off' ? 0 : this.tune.vol * (L > 0.4 ? 0.25 : 1), 0.8); this.write(c.currentTime + 0.25); }
    A.set(this.drone.gain, !old || this.mood === 'off' ? 0 : this.mood === 'grief' ? 0.12 : 0.05 + L * 0.13, 0.6); A.set(this.lp.frequency, 240 + L * 900, 0.6);
    const beat = 60 / (L > 0.4 ? 126 : 84) / 4; if (this.next < c.currentTime) this.next = c.currentTime + 0.05; while (this.next < c.currentTime + 0.16) {
      const s = this.step++ % 32, t = this.next; this.next += beat; if (L > 0.12 && this.id !== 'off') { const p = L > 0.45, low = [0, 6, 10, 16, 22, 26].includes(s), hi = [3, 7, 11, 13, 19, 23, 27, 29, 30, 31].includes(s); if (low) this.drum(t, 78, 0.3 * L + 0.1, false); if (p && hi) this.drum(t, 250 + (s % 3) * 30, 0.16 * L, true); if (L > 0.75 && s % 2 === 0) this.drum(t, 175, 0.09 * L, true); }
      if (old && s === 0 && L < 0.35 && this.mood !== 'off' && (this.phrase++ % 3 !== 2 || this.mood === 'grief')) { let at = t + 0.4, n = 2 + Math.random() * 3 | 0; for (let i = 0; i < 3 + Math.random() * 2; i++) { const len = 0.7 + Math.random() * 1.3; this.flute(at, SCALE[n] - (this.mood === 'grief' ? 12 : 0), len, 0.055); at += len; n = Math.max(0, Math.min(7, n + (Math.random() * 3 | 0) - 1)); } }
    }
  }
}
