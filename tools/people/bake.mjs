// Gives the downloaded villagers a skeleton: joint positions, bone weights and a light version for distance.
// node bake.mjs <folder with source .glb files> <output folder>   (needs @gltf-transform/core, meshoptimizer and ffmpeg)
import { Document, NodeIO } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import path from 'path';
import { execFileSync } from 'child_process';
import { writeFileSync, unlinkSync } from 'fs';
const ff = (args, input) => execFileSync(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', ...args], { input, maxBuffer: 1e8 });
const shrink = (t, s) => execFileSync(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-f', 'image2pipe', '-i', '-', '-vf', `scale=${s}:${s}:flags=lanczos`, '-q:v', '3', '-f', 'image2pipe', '-c:v', 'mjpeg', '-'], { input: t.getImage(), maxBuffer: 1e8 });
const [src, out] = process.argv.slice(2), H = 1.75;
// sh = shoulder joint [x, y]; el, wr = elbow and wrist height; hem = bottom edge of the long garment (legs move freely below it); ex, wx = elbow and wrist distance from the middle; rad = arm radius
const SET = {
  saree: { from: 'indian-woman-in-saree', face: 'realistic-young-indian-woman', sh: [.175, 1.36], el: 1.09, wr: .885, hem: .085, ex: 0.222, wx: 0.225, rad: 0.05 },
  elder: { from: 'indian-old-woman-in-sari', sh: [.185, 1.33], el: 1.06, wr: .865, hem: .095, ex: 0.272, wx: 0.32, rad: 0.06 },
  salwar: { from: 'indian-woman-in-salwar-kameez', sh: [.165, 1.36], el: 1.12, wr: .895, hem: .43, ex: 0.225, wx: 0.255, rad: 0.05 },
  young: { from: 'realistic-young-indian-woman', sh: [.165, 1.37], el: 1.11, wr: .895, hem: .77, ex: 0.235, wx: 0.26, rad: 0.055 },
  mundu_man: { from: 'south-indian-man-in-dhoti', sh: [.20, 1.38], el: 1.12, wr: .875, hem: .115, ex: 0.24, wx: 0.27, rad: 0.06 },
  kurta: { from: 'indian-man-in-kurta', sh: [.195, 1.38], el: 1.12, wr: .865, hem: .50, ex: 0.22, wx: 0.275, rad: 0.055 },
};
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const seg = (x, y, z, a, b) => { const u = [0, 1, 2].map(i => b[i] - a[i]), p = [x - a[0], y - a[1], z - a[2]], t = Math.min(1, Math.max(0, (p[0] * u[0] + p[1] * u[1] + p[2] * u[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2))); return Math.hypot(p[0] - u[0] * t, p[1] - u[1] * t, p[2] - u[2] * t); };
await MeshoptSimplifier.ready; const io = new NodeIO();
async function load(name) { // scaled to H metres, standing on the ground
  const d0 = await io.read(path.join(src, name + '.glb')), pr = d0.getRoot().listMeshes()[0].listPrimitives()[0], m0 = pr.getMaterial(), pos = Float32Array.from(pr.getAttribute('POSITION').getArray()), nor = Float32Array.from(pr.getAttribute('NORMAL').getArray()), uv = Float32Array.from(pr.getAttribute('TEXCOORD_0').getArray()), idx = Uint32Array.from(pr.getIndices().getArray()), n = pos.length / 3;
  let lo = 1e9, hi = -1e9; for (let i = 0; i < n; i++) { lo = Math.min(lo, pos[i * 3 + 1]); hi = Math.max(hi, pos[i * 3 + 1]); } const k = H / (hi - lo); for (let i = 0; i < n; i++) { pos[i * 3] *= k; pos[i * 3 + 1] = (pos[i * 3 + 1] - lo) * k; pos[i * 3 + 2] *= k; } return { m0, pos, nor, uv, idx };
}
const pixels = m => { const N = 512, px = ff(['-f', 'image2pipe', '-i', '-', '-vf', `scale=${N}:${N}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], Buffer.from(m.getBaseColorTexture().getImage())), k = v => Math.min(N - 1, Math.max(0, v * N | 0)); return (uv, i) => { const o = (k(uv[i * 2 + 1]) * N + k(uv[i * 2])) * 3; return [px[o], px[o + 1], px[o + 2]]; }; };
// Lays the front of F's face over the body's own blurred one: the old face sinks in, the new one's edge is tucked under it. Both textures end up side by side.
function newFace(A, F) {
  const at = pixels(F.m0), dark = i => { const p = at(F.uv, i); return p[0] + p[1] + p[2] < 235; };
  const e = (x, y) => (x / .080) ** 2 + ((y - 1.612) / .112) ** 2, pos = [...A.pos], nor = [...A.nor], uv = [], idx = [...A.idx], map = new Map();
  for (let i = 0; i < A.pos.length / 3; i++) { uv.push(A.uv[i * 2] * .5, A.uv[i * 2 + 1]); if (pos[i * 3 + 2] > .01) pos[i * 3 + 2] -= .026 * ss(1, .6, e(pos[i * 3], pos[i * 3 + 1])); }
  const keep = i => { const x = F.pos[i * 3], y = F.pos[i * 3 + 1], z = F.pos[i * 3 + 2]; return z > .012 && e(x, y) < 1.12 && !(dark(i) && (y > 1.668 || Math.abs(x) > .064)); };
  const add = i => { if (!map.has(i)) { map.set(i, pos.length / 3); const [x, y, z] = F.pos.subarray(i * 3, i * 3 + 3); pos.push(x, y, z + .003 - .016 * ss(.68, 1.05, e(x, y))); nor.push(...F.nor.subarray(i * 3, i * 3 + 3)); uv.push(.5 + F.uv[i * 2] * .5, F.uv[i * 2 + 1]); } return map.get(i); };
  for (let i = 0; i < F.idx.length; i += 3) { const t = F.idx.subarray(i, i + 3); if (t.every(keep)) idx.push(...[...t].map(add)); }
  return { pos: Float32Array.from(pos), nor: Float32Array.from(nor), uv: Float32Array.from(uv), idx: Uint32Array.from(idx) };
}
const pair = (a, b, s) => { const p = [a, b].map((t, i) => { const f = path.join(out, `.t${i}.jpg`); writeFileSync(f, t.getImage()); return f; }), r = ff(['-i', p[0], '-i', p[1], '-filter_complex', `[0]scale=${s}:${s}:flags=lanczos[a];[1]scale=${s}:${s}:flags=lanczos[b];[a][b]hstack`, '-q:v', '3', '-f', 'image2pipe', '-c:v', 'mjpeg', '-']); p.forEach(f => unlinkSync(f)); return r; };
for (const [id, c] of Object.entries(SET)) {
  let { m0, pos, nor, uv, idx } = await load(c.from), F = null; const own = pos.length / 3, look = pixels(m0), skin = Array.from({ length: own }, (_, i) => { const [r, g, b] = look(uv, i); return r > g && g > b && (r - g) / r > .10 && b / r > .40 && b / r < .84 && r > 60; });
  for (let k = 0; k < 3; k++) { const s = skin.slice(); for (let i = 0; i < idx.length; i += 3) { const t = idx.subarray(i, i + 3); if ([...t].some(v => skin[v])) for (const v of t) if (v < own) s[v] = true; } s.forEach((v, i) => { skin[i] = v; }); } // nails and shaded edges belong to the hand too
  if (c.face) { F = await load(c.face); ({ pos, nor, uv, idx } = newFace({ pos, nor, uv, idx }, F)); }
  const n = pos.length / 3;
  const depth = (x, y) => { const v = []; for (let i = 0; i < n; i++) if (Math.abs(pos[i * 3] - x) < .035 && Math.abs(pos[i * 3 + 1] - y) < .03) v.push(pos[i * 3 + 2]); v.sort((a, b) => a - b); return v.length ? (v[v.length * .1 | 0] + v[v.length * .9 | 0]) / 2 : 0; };
  const arms = [1, -1].map(side => { const zE = depth(c.ex * side, c.el), zW = depth(c.wx * side, c.wr); return { side, S: [c.sh[0] * side, c.sh[1], zE * .6], E: [c.ex * side, c.el, zE], W: [c.wx * side, c.wr, zW] }; });
  const J = new Uint8Array(n * 4), G = new Float32Array(n * 4), stat = {};
  for (let i = 0; i < n; i++) {
    const [x, y, z] = pos.subarray(i * 3, i * 3 + 3), b = new Float32Array(16); let left = 1;
    arms.forEach((A, a) => { // engine x is mirrored against the rig: +x is the left arm (bones 4-6)
      const X = x * A.side; if (X < .05) return; const low = y < A.W[1] - .025, hand = y < A.W[1] + .01 && y > A.W[1] - .24 && skin[i] && X > c.wx - .10 && Math.abs(z - A.W[2] - .01) < .13 ? 0 : 9, off = low ? hand : Math.min(seg(x, y, z, A.S, A.E) - .012, seg(x, y, z, A.E, A.W), hand), near = ss(c.rad + .022, c.rad - .006, off); const U = [0, 1, 2].map(j => A.E[j] - A.S[j]), L = Math.hypot(...U), t = ((x - A.S[0]) * U[0] + (y - A.S[1]) * U[1] + (z - A.S[2]) * U[2]) / L; // metres down the upper arm
      const inA = ss(-.045, .075, t) * near * (hand ? ss(.0, .03, X - (c.sh[0] - .075)) : 1); if (inA <= 0) return;
      const f = ss(.035, -.035, y - A.E[1]), h = ss(.022, -.022, y - A.W[1]), o = a ? 7 : 4; b[o] += inA * (1 - f); b[o + 1] += inA * f * (1 - h); b[o + 2] += inA * f * h; left -= inA;
    });
    const head = ss(1.455, 1.52, y) , chest = ss(1.17, 1.33, y), spine = ss(.98, 1.14, y), leg = ss(.97, .74, y), gar = ss(c.hem - .02, c.hem + .015, y), wide = .014 + (c.hem < .2 ? .15 : .105) * gar, R = ss(wide, -wide, x), shin = gar > .5 && c.hem < .2 ? ss(.66, .36, y) : ss(.56, .455, y), foot = c.hem < .2 ? (1 - gar) * ss(.105, .075, y) : ss(.125, .07, y);
    b[3] += left * head; b[2] += left * (1 - head) * chest; b[1] += left * (1 - chest) * spine; const low = left * (1 - spine) * (1 - chest); b[0] += low * (1 - leg);
    for (const [o, q] of [[10, 1 - R], [13, R]]) { b[o] += low * leg * q * (1 - shin); b[o + 1] += low * leg * q * shin * (1 - foot); b[o + 2] += low * leg * q * shin * foot; }
    const top = [...b.keys()].sort((p, q) => b[q] - b[p]).slice(0, 4), sum = top.reduce((s, q) => s + b[q], 0); top.forEach((q, a) => { J[i * 4 + a] = q; G[i * 4 + a] = b[q] / sum; }); stat[top[0]] = (stat[top[0]] || 0) + 1;
  }
  const [light, err] = MeshoptSimplifier.simplify(idx, pos, 3, Math.floor(3600 / 1) * 3, .05, []), idx16 = a => n < 65536 ? Uint16Array.from(a) : a;
  const r = v => v.map(q => +q.toFixed(3)), joints = { S: r(arms[0].S), E: r(arms[0].E), W: r(arms[0].W), S2: r(arms[1].S), E2: r(arms[1].E), W2: r(arms[1].W) };
  const d = new Document(), buf = d.createBuffer(), acc = (t, a) => d.createAccessor().setType(t).setArray(a).setBuffer(buf), A = { POSITION: acc('VEC3', pos), NORMAL: acc('VEC3', Float32Array.from(nor)), TEXCOORD_0: acc('VEC2', Float32Array.from(uv)), JOINTS_0: acc('VEC4', J), WEIGHTS_0: acc('VEC4', G) };
  const tex = (t, size, two) => t && d.createTexture(id).setImage(two ? pair(t, two, size) : shrink(t, size)).setMimeType('image/jpeg'), mat = d.createMaterial(id).setRoughnessFactor(.82).setMetallicFactor(0).setBaseColorTexture(tex(m0.getBaseColorTexture(), 1536, F?.m0.getBaseColorTexture())).setNormalTexture(tex(m0.getNormalTexture(), 1024, F?.m0.getNormalTexture())), scene = d.createScene();
  for (const [name, ix] of [['full', idx], ['light', light]]) { const p = d.createPrimitive().setIndices(acc('SCALAR', idx16(ix))).setMaterial(mat); for (const q in A) p.setAttribute(q, A[q]); scene.addChild(d.createNode(name).setMesh(d.createMesh(name).setExtras({ joints }).addPrimitive(p))); }
  await io.write(path.join(out, id + '.glb'), d); console.log(id, 'tris', idx.length / 3, light.length / 3, 'err', err.toFixed(3), JSON.stringify(joints), JSON.stringify(stat), 'tex', m0.getBaseColorTexture().getSize().join('x'));
}
