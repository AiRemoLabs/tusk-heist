// Voices of the place, one at a time with quiet between them: birds of Kerala by day, owl, nightjar and frogs by night, a far temple bell and a cycle bell near houses.
// Pure soft notes only, never a steady noise.
const glide = (A, o, at, f, f2, d, v, a = 0.03) => A.tone(o, { f, f2, d, v, a, at });
export const VOICES = {
  koel(A, o) { const n = 4 + Math.random() * 4 | 0, b = 780 + Math.random() * 120; for (let i = 0; i < n; i++) { glide(A, o, i * 0.82, b + i * 38, b + i * 42 + 60, 0.12, 0.05 + i * 0.008, 0.04); glide(A, o, i * 0.82 + 0.17, b * 1.25 + i * 50, b * 1.5 + i * 55, 0.34, 0.07 + i * 0.010, 0.07); } },
  bulbul(A, o) { const b = 1750 + Math.random() * 300; [[1, 1.12, 0.10], [1.32, 1.2, 0.12], [1.12, 1.4, 0.10], [1.5, 1.18, 0.2]].forEach(([p, q, d], i) => glide(A, o, i * 0.19, b * p, b * q, d, 0.075, 0.02)); if (Math.random() < 0.6) [[1.2, 1.35, 0.1], [1.5, 1.2, 0.22]].forEach(([p, q, d], i) => glide(A, o, 1.5 + i * 0.2, b * p, b * q, d, 0.06, 0.02)); },
  barbet(A, o) { const b = 820 + Math.random() * 80, n = 5 + Math.random() * 4 | 0; for (let i = 0; i < n; i++) { glide(A, o, i * 0.52, b, b * 1.02, 0.09, 0.05, 0.02); glide(A, o, i * 0.52 + 0.14, b * 1.16, b * 1.1, 0.2, 0.065, 0.03); } },
  dove(A, o) { const b = 470 + Math.random() * 60; for (let i = 0; i < 3; i++) { glide(A, o, i * 1.25, b, b * 1.12, 0.16, 0.09, 0.05); glide(A, o, i * 1.25 + 0.27, b * 1.15, b * 0.98, 0.42, 0.10, 0.09); } },
  coucal(A, o) { const b = 330 + Math.random() * 50, n = 8 + Math.random() * 5 | 0; for (let i = 0; i < n; i++) glide(A, o, i * 0.23, b * (1.12 - 0.016 * i), b * (1.02 - 0.016 * i), 0.13, 0.12, 0.03); },
  sunbird(A, o) { const b = 3000 + Math.random() * 500; let t = 0; for (let i = 0; i < 9; i++) { glide(A, o, t, b * (0.9 + Math.random() * 0.3), b * (0.95 + Math.random() * 0.3), 0.045, 0.022, 0.012); t += 0.08 + Math.random() * 0.07; } },
  magpie(A, o) { const b = 2100 + Math.random() * 300, N = [1, 1.25, 1.12, 1.5, 1.33, 1]; N.forEach((p, i) => glide(A, o, i * 0.24, b * p * 0.97, b * p, 0.15, 0.05, 0.03)); },
  owl(A, o) { for (const [t, d] of [[0, 0.22], [0.5, 0.2], [0.8, 0.55]]) glide(A, o, t, 350, 325, d, 0.10, 0.06); },
  nightjar(A, o) { for (let i = 0; i < 7; i++) glide(A, o, i * (0.42 - i * 0.03), 720, 610, 0.07, 0.05, 0.015); },
  cricket(A, o) { const f = 3900 + Math.random() * 500; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) glide(A, o, j * 0.62 + i * 0.055, f, f * 0.99, 0.03, 0.02, 0.01); },
  frog(A, o) { const f = 260 + Math.random() * 160; for (let i = 0; i < 4; i++) glide(A, o, i * 0.3, f, f * 1.25, 0.09, 0.05, 0.02); },
  bell(A, o) { for (let j = 0; j < 3; j++) for (const [p, v, d] of [[1, 0.07, 3.2], [2.01, 0.035, 2.2], [2.99, 0.022, 1.4], [4.2, 0.012, 0.7]]) glide(A, o, j * 1.9, 392 * p, 391.5 * p, d, v, 0.006); },
  cycle(A, o) { for (const t of [0, 0.11, 0.42, 0.53]) for (const [f, v] of [[2090, 0.025], [3340, 0.012]]) glide(A, o, t, f, f, 0.28, v, 0.003); },
};
const FOREST = ['koel', 'bulbul', 'barbet', 'dove', 'coucal', 'sunbird', 'magpie', 'bulbul', 'magpie'], FIELDS = ['koel', 'bulbul', 'dove', 'sunbird', 'magpie', 'coucal', 'sunbird'], NIGHT = ['cricket', 'cricket', 'owl', 'cricket', 'nightjar', 'frog', 'cricket'];
export class Nature {
  constructor(A) { this.A = A; this.wait = 1.5; this.last = ''; }
  update(dt, { cam, night, amount, water }) {
    if (!amount || (this.wait -= dt) > 0) return; this.wait = (2.2 + Math.random() * 3.2) / amount; const home = Math.min(Math.hypot(cam.x + 300, cam.z - 520), Math.hypot(cam.x - 620, cam.z - 620)); let list = night > 0.5 ? NIGHT : cam.z < 150 ? FOREST : FIELDS; if (night > 0.5 && water > 0.05) list = ['frog', ...list, 'frog']; let id; do id = list[Math.random() * list.length | 0]; while (id === this.last && id !== 'cricket'); if (home < 190 && Math.random() < 0.13) id = Math.random() < 0.4 ? 'bell' : 'cycle';
    const a = Math.random() * 6.28, r = (id === 'bell' ? 70 : 18) + Math.random() * 45, o = this.A.out({ x: cam.x + Math.cos(a) * r, y: cam.y + 6, z: cam.z + Math.sin(a) * r }, 45, 300, 0.45); if (o) { this.last = id; this.count = (this.count || 0) + 1; VOICES[id](this.A, o); }
  }
}
