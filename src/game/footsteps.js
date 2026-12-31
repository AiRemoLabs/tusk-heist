// The sound of one step in soft boots, calculated: the heel lands, the sole rolls, the toe pushes off, and the ground answers with grit, leaves or water.
// renderStep(surface, variant, sampleRate) -> Float32Array
const S = { // thump: pitch, loudness; sole: cut-off, loudness; grit: grains, pitch from-to, loudness; brush: pitch, loudness; end: overall cut-off
  tar: { th: [120, 0.34], so: [760, 1.0], gr: [9, 1300, 2800, 0.09], br: [1500, 0.05], end: 3200 }, rock: { th: [135, 0.36], so: [900, 0.95], gr: [12, 1600, 3600, 0.13], br: [1700, 0.05], end: 3800 },
  dirt: { th: [105, 0.36], so: [560, 1.0], gr: [34, 700, 2200, 0.13], br: [900, 0.24], end: 3000 }, grass: { th: [98, 0.32], so: [480, 0.9], gr: [26, 1800, 4200, 0.05], br: [2300, 0.34], end: 4200 },
  mud: { th: [90, 0.4], so: [420, 1.1], gr: [10, 400, 900, 0.18], br: [600, 0.25], end: 1700 }, water: { th: [60, 0.3], so: [380, 0.6], gr: [16, 380, 1100, 0.30], br: [900, 0.55], end: 2600 } };
export const SURFACES = Object.keys(S);
export function renderStep(surf, variant, sr) {
  const k = S[surf] || S.dirt, N = Math.round(sr * 0.42), D = new Float32Array(N); let seed = 911 + variant * 7919 + surf.length * 31; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, W = 2 * Math.PI / sr;
  const toe = 0.095 + rnd() * 0.03, press = (t, t0, a, d) => t < t0 ? 0 : (1 - Math.exp(-(t - t0) / a)) * Math.exp(-(t - t0) / d), weight = t => press(t, 0, 0.007, 0.045) + 0.45 * press(t, toe, 0.012, 0.05);
  const c1 = 1 - Math.exp(-W * k.so[0]), c2 = 1 - Math.exp(-W * k.br[0]), c3 = 1 - Math.exp(-W * k.br[0] * 0.45); let a = 0, b = 0, u = 0, v = 0, ph = 0, ph2 = 0;
  for (let i = 0; i < N; i++) { const t = i / sr, x = rnd() * 2 - 1; ph += W * k.th[0] * (1 + 0.5 * Math.exp(-t / 0.02)); ph2 += W * k.th[0] * 1.25; a += c1 * (x - a); b += c1 * (a - b); u += c2 * (x - u); v += c3 * (u - v); D[i] = k.th[1] * (Math.sin(ph) * press(t, 0, 0.005, 0.038) + 0.35 * Math.sin(ph2) * press(t, toe, 0.01, 0.03)) + k.so[1] * b * 5 * weight(t) + k.br[1] * (u - v) * 3 * Math.sin(Math.PI * Math.min(1, t / 0.26)) ** 2; }
  for (let g = 0; g < k.gr[0]; g++) { const t0 = 0.006 + (rnd() < 0.65 ? rnd() ** 1.5 * 0.09 : toe + rnd() * 0.09), f = k.gr[1] * (k.gr[2] / k.gr[1]) ** rnd(), wet = surf === 'water' || surf === 'mud', d = wet ? 0.012 + rnd() * 0.02 : 0.0018 + rnd() * 0.004, v0 = k.gr[3] * (0.3 + 0.7 * rnd()), i0 = t0 * sr | 0; let p = rnd() * 6; for (let i = 0; i < d * 7 * sr && i0 + i < N; i++) { const t = i / sr; p += W * f * (wet ? 1 + 9 * t : 1); D[i0 + i] += v0 * Math.sin(p) * Math.exp(-t / d) * Math.min(1, t / (wet ? 0.004 : 0.0007)); } }
  const c = 1 - Math.exp(-W * k.end); let q = 0, r = 0, pk = 0; for (let i = 0; i < N; i++) { q += c * (D[i] - q); r += c * (q - r); D[i] = r * Math.min(1, (N - i) / (0.06 * sr)); pk = Math.max(pk, Math.abs(D[i])); } for (let i = 0; i < N; i++) D[i] /= pk; return D;
}
