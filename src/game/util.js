// Small maths helpers shared by the game code.
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const dampAngle = (a, b, rate, dt) => wrap(a + wrap(b - a) * (1 - Math.exp(-rate * dt)));
export const turnTo = (a, b, max) => { const d = wrap(b - a); return wrap(a + clamp(d, -max, max)); };
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const headingTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
export const pick = (arr, r) => arr[Math.floor(r * arr.length) % arr.length];
export const fmtDist = d => d > 995 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 5) * 5 + ' m';
