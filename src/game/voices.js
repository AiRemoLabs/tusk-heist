// Spoken lines. voices.json says which recording belongs to which speaker and text; tools/voices/make.mjs records them.
import INDEX from './voices.json';
const CALLS = Object.keys(INDEX).filter(k => k.startsWith('call|'));
export class Voices {
  constructor(G) { this.G = G; this.files = new Map(); this.now = null; this.missing = new Set(); this.log = []; }
  get on() { return this.G.settings.voice !== 'off'; }
  // Seconds a line takes to say, 0 when there is no recording or voices are off.
  length(who, text) { return this.on ? INDEX[who + '|' + text]?.[1] || 0 : 0; }
  fetch(key) { const f = INDEX[key]?.[0], c = this.G.audio.c; if (!f || !c) return null; let e = this.files.get(f); if (!e) { e = { buf: null }; e.ready = fetch(`voices/${f}.mp3`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(b => c.decodeAudioData(b)).then(b => { e.buf = b; }).catch(() => { this.files.delete(f); }); this.files.set(f, e); } return e; }
  // Load ahead what may be needed at once.
  ready() { for (const k in INDEX) if (/^(call|gun|man|woman|Driver|Contractor)/.test(k)) this.fetch(k); }
  prepare(who, text) { const k = who + '|' + text; if (!INDEX[k]) this.missing.add(k); else if (this.on) this.fetch(k); }
  source(buf, to, rate = 1, skip = 0) { const s = this.G.audio.c.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate; s.connect(to); s.start(0, skip); return s; }
  // A line of the story. People who are not here speak through the radio.
  speak(who, text) {
    this.hush(); const { G } = this, a = G.audio, key = who + '|' + text; this.log.push(key); if (!this.on || !a.ok || G.fast) return; const e = this.fetch(key); if (!e) return; const line = this.now = { t: a.c.currentTime, s: null };
    e.ready.then(() => { const late = a.c.currentTime - line.t; if (this.now !== line || !e.buf || late > e.buf.duration - 0.2) return; const g = line.g = a.gain(0.95, a.master);
      let to = g; if (who !== 'Raghavan' && who !== 'narr' && !G.cut.active) { const hi = a.filter('highpass', 420), lo = a.filter('lowpass', 3300), mid = a.filter('peaking', 1700, 0.9); mid.gain.value = 6; hi.connect(lo).connect(mid).connect(g); g.gain.value = 0.7; to = hi; }
      line.s = this.source(e.buf, to, 1, late > 0.15 ? late : 0); if (G.paused) line.s.playbackRate.value = 0; this.duck(true); line.s.onended = () => { if (this.now === line) { this.now = null; this.duck(false); } }; });
  }
  hush() { const n = this.now; this.now = null; if (!n?.s) return; const c = this.G.audio.c; n.g.gain.setTargetAtTime(0, c.currentTime, 0.03); n.s.onended = null; n.s.stop(c.currentTime + 0.15); this.duck(false); }
  hold(v) { const s = this.now?.s; if (s) s.playbackRate.value = v ? 0 : 1; } // pause menu
  duck(v) { this.G.audio.music?.volume(this.G.settings.musicVol * (v ? 0.4 : 1)); }
  // Somebody in the world calls out: gunmen, villagers, shopkeepers. Everyone keeps one voice, a little higher or lower than the next.
  cry(n, text) {
    const { G } = this, a = G.audio; n.voice ??= n.boss ? 'Contractor' : n.group === 'X' ? 'Driver' : n.hostile ? 'gun' + (Math.random() * 3 | 0) : (n.actor.woman ? 'woman' : 'man') + (Math.random() * 2 | 0); n.tone ??= n.boss ? 1 : 0.95 + Math.random() * 0.1; const key = n.voice + '|' + text; this.log.push(key); if (!INDEX[key]) this.missing.add(key);
    if (!this.on || G.fast || !a.ok) return; const e = this.fetch(key); e?.ready.then(() => { if (!e.buf || n.down) return; const o = a.out(n.pos, 9, 90, 0.25); if (o) n.saying = this.source(e.buf, o, n.tone); });
  }
  silence(n) { try { n.saying?.stop(); } catch { /* already over */ } n.saying = null; }
  // The officer shouting to drive elephants on (H). False when the recordings are not loaded yet.
  call() {
    const a = this.G.audio; if (!a.ok || this.G.fast || !CALLS.length) return true; let k; do k = CALLS[Math.random() * CALLS.length | 0]; while (CALLS.length > 1 && k === this.lastCall); const e = this.fetch(k); if (!e?.buf) return false; this.lastCall = k; const c = a.c;
    if (this.calling) { this.calling.g.gain.setTargetAtTime(0, c.currentTime, 0.03); } const g = a.gain(1.5), hard = c.createWaveShaper(), x = new Float32Array(257); for (let i = 0; i < 257; i++) x[i] = Math.tanh((i / 128 - 1) * 2.2) * 0.8; hard.curve = x; const up = a.filter('peaking', 2300, 0.8); up.gain.value = 5; g.connect(hard).connect(up); up.connect(a.sfx); const far = a.gain(0.8, a.echoIn); up.connect(far); this.calling = { g, s: this.source(e.buf, g, 0.97 + Math.random() * 0.06) }; return true;
  }
}
