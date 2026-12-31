// The officer's clothes: uniform, dhoti, pant and shirt, swimwear. The face, hands and body stay the officer's own; sleeves and trouser legs
// are drawn in to bare arms and calves where a costume is shorter, the dhoti is a cloth wrapped round the measured body.
import { eyesOnly } from './eyes.js';
import * as THREE from 'three';
import { M, lin } from './models.js';
export const COSTUMES = [['uniform', 'Forest uniform'], ['dhoti', 'Traditional dhoti'], ['casual', 'Pant and shirt'], ['swim', 'Swimwear']];
const SKIN = 0, SHIRT = 1, LOWER = 2, BOOTS = 3, HAT = 8, DHOTI = 9, TAU = Math.PI * 2;
const LOOK = {
  dhoti: { shirt: '#efe9dc', sleeve: .23, bare: true },
  casual: { shirt: '#5f84a8', lower: '#38404e', boots: '#4a3020' },
  swim: { shirt: '#1f6f86', lower: '#1b2740', sleeve: -1, calf: .53, bare: true },
};
const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const at = (T, x) => { if (x <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (x <= T[i][0]) return mix(T[i - 1][1], T[i][1], sst(T[i - 1][0], T[i][0], x)); return T.at(-1)[1]; };
const ARM = [[0, .056], [.09, .055], [.18, .050], [.275, .041], [.33, .043], [.42, .035], [.48, .028], [.51, .024], [.56, .018]], CALF = [[.05, .036], [.13, .036], [.22, .043], [.34, .057], [.42, .055], [.50, .056]];
const J = [[.19, 1.44, -.01], [.245, 1.17, -.02], [.265, .92, .02]];
// How far down the arm a point is, in metres from the shoulder.
function along(x, y, z) {
  let best = 9, r = 0, base = 0; for (let k = 0; k < 2; k++) { const a = J[k], b = J[k + 1], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d); let t = ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / L; if (k === 0) t = Math.min(t, L); else t = Math.max(t, 0); const e = Math.hypot(x - a[0] - d[0] / L * t, y - a[1] - d[1] / L * t, z - a[2] - d[2] / L * t); if (e < best) { best = e; r = base + t; } base += L; } return r;
}
let skinTone = null;
function skinColour(geo, map, tint) {
  if (skinTone) return skinTone; const c = document.createElement('canvas'), n = c.width = c.height = 512, g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(map.image, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data, p = geo.attributes.position, uv = geo.attributes.uv, part = geo.attributes.uv1, s = [0, 0, 0]; let k = 0;
  for (let i = 0; i < p.count; i++) if (Math.round(part.getX(i)) === SKIN && p.getY(i) < .93 && p.getY(i) > .7) { const o = (Math.min(n - 1, uv.getY(i) * n | 0) * n + Math.min(n - 1, uv.getX(i) * n | 0)) * 4; for (let j = 0; j < 3; j++) s[j] += (d[o + j] / 255) ** 2.2; k++; }
  const t = lin(tint); return skinTone = s.map((v, j) => v / k * t[j] * .84);
}
const cache = new Map();
export function costume(id, model, skinTint, wet, finish) {
  const key = id + model; let c = cache.get(key); if (c) return c; const L = LOOK[id], src = Object.values(M[model])[0], g = src.geo, n = g.attributes.position.count;
  const pos = f32(g.attributes.position), nor = new Float32Array(n * 3), part = new Float32Array(n), arm = new Float32Array(n), col = new Float32Array(n * 3).fill(1), si = g.attributes.skinIndex, sw = g.attributes.skinWeight, P = i => Math.round(g.attributes.uv1.getX(i));
  for (let i = 0; i < n; i++) { part[i] = P(i); nor[i * 3] = g.attributes.normal.getX(i); nor[i * 3 + 1] = g.attributes.normal.getY(i); nor[i * 3 + 2] = g.attributes.normal.getZ(i); for (let k = 0; k < 4; k++) { const b = si.getComponent(i, k); if (b >= 4 && b <= 9) arm[i] += sw.getComponent(i, k); } const t = part[i] === SKIN ? skinTint : part[i] === SHIRT ? L.shirt : part[i] === LOWER ? L.lower || '#ffffff' : part[i] === BOOTS ? L.boots || '#ffffff' : null; if (t) col.set(lin(t), i * 3); else col.set(lin(part[i] === 4 ? '#1c1613' : '#d8d2ca'), i * 3); }
  const inner = new Uint8Array(n); // the inside of a cuff or trouser leg, which bare skin does not have
  // Draws a tube of cloth in to a limb: round the middle of each slice, to the given thickness.
  const draw = (want, slice, radius, blend, flat) => {
    const bins = new Map(), id = []; for (let i = 0; i < n; i++) { if (!want(i)) continue; const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], s = slice(Math.abs(x), y, z), sd = x > 0 ? 100 : 0; id.push([i, s, sd]); const b = sd + Math.round(s / .03), q = bins.get(b) || [9, 9, 9, -9, -9, -9]; [x, y, z].forEach((c, k) => { q[k] = Math.min(q[k], c); q[k + 3] = Math.max(q[k + 3], c); }); bins.set(b, q); }
    for (const [b, q] of bins) bins.set(b, [0, 1, 2].map(k => (q[k] + q[k + 3]) / 2).concat(1)); for (let n = 0; n < 6; n++) for (const [b, q] of [...bins]) { const u = bins.get(b - 1), v = bins.get(b + 1); if (u && v) bins.set(b, [0, 1, 2].map(k => q[k] / 2 + u[k] / 4 + v[k] / 4).concat(1)); }
    const mid = (sd, s) => { const f = s / .03, a = Math.floor(f), t = f - a, u = bins.get(sd + a) || bins.get(sd + a + 1) || bins.get(sd + a - 1), v = bins.get(sd + a + 1) || u; return [0, 1, 2].map(k => mix(u[k] / u[3], v[k] / v[3], t)); };
    for (const [i, s, sd] of id) { const w = blend(s, i); if (w <= 0) continue; const cap = !flat && s < .02, m = mid(sd, cap ? .02 : s), d = [pos[i * 3] - m[0], flat ? 0 : pos[i * 3 + 1] - m[1], pos[i * 3 + 2] - m[2]]; if (!flat && !cap) { const e = s < .275 ? [(sd ? 1 : -1) * .055, -.27, -.01] : [(sd ? 1 : -1) * .02, -.25, .04], l = Math.hypot(...e), h = (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / l; for (let k = 0; k < 3; k++) d[k] -= e[k] / l * h; }
      const l = Math.hypot(...d) || 1, r = cap ? .057 : radius(s); if (w > .9 && !cap && (d[0] * nor[i * 3] + d[1] * nor[i * 3 + 1] + d[2] * nor[i * 3 + 2]) / l < -.15) inner[i] = 1; const k0 = w * (r - l) / l; for (let k = 0; k < 3; k++) { pos[i * 3 + k] += d[k] * k0; nor[i * 3 + k] = mix(nor[i * 3 + k], d[k] / l, w); } }
  };
  if (L.sleeve !== undefined) draw(i => part[i] === SHIRT && arm[i] > .5, along, s => at(ARM, s), L.sleeve > 0 ? s => sst(L.sleeve - .012, L.sleeve + .004, s) : (s, i) => sst(.45, .8, arm[i]));
  if (L.calf) draw(i => part[i] === LOWER && pos[i * 3 + 1] < L.calf + .02, (x, y) => y, s => at(CALF, s), s => sst(L.calf, L.calf - .015, s), true);
  if (id === 'swim') for (let i = 0; i < n; i++) if (part[i] === SHIRT && arm[i] < .5) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2] + .005, l = Math.hypot(x, z); if (y > 1.455 && l < .125) { const k = sst(1.455, 1.485, y), r = Math.min(l, .062); pos[i * 3] = mix(x, x / l * r, k); pos[i * 3 + 2] = mix(z, z / l * r, k) - .005; const f = sst(1.43, 1.47, y) * .9; nor[i * 3] = mix(nor[i * 3], x / l * .8, f); nor[i * 3 + 1] = mix(nor[i * 3 + 1], .55, f); nor[i * 3 + 2] = mix(nor[i * 3 + 2], z / l * .8, f); } } // no collar
  const keep = [], bare = L.bare, drop = i => part[i] === HAT || part[i] === 7 || (bare && (part[i] === BOOTS || (part[i] === SKIN && pos[i * 3 + 1] < .4))) || (id === 'dhoti' && part[i] === LOWER);
  for (let i = 0; i < g.index.count; i += 3) { const a = g.index.getX(i); if (inner[a] && inner[g.index.getX(i + 1)] && inner[g.index.getX(i + 2)]) continue; if (!drop(a)) keep.push(a, g.index.getX(i + 1), g.index.getX(i + 2)); }
  const out = { position: [pos], normal: [nor], uv: [f32(g.attributes.uv)], aPart: [part], aArm: [arm], color: [col], skinIndex: [ints(si)], skinWeight: [f32(sw)] }; let count = n;
  const add = (o, index) => { const m = o.position.length / 3; for (const k in out) out[k].push(o[k]); for (const i of index) keep.push(i + count); count += m; };
  if (id === 'dhoti') { const d = dhoti(g, P, arm, model.endsWith('light')); add(d, d.index); } const first = keep.length;
  if (bare) { const f = feet(model.endsWith('light') ? 'light' : 'full'); add(f, f.index); }
  const geo = new THREE.BufferGeometry(), size = { position: 3, normal: 3, uv: 2, aPart: 1, aArm: 1, color: 3, skinIndex: 4, skinWeight: 4 };
  for (const k in out) { const A = k === 'skinIndex' ? new Uint16Array(count * 4) : new Float32Array(count * size[k]); let o = 0; for (const a of out[k]) { A.set(a, o); o += a.length; } geo.setAttribute(k, new THREE.BufferAttribute(A, size[k])); }
  geo.setIndex(keep); finish(geo); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 1.6);
  let mat = cloth(Object.values(M.officer)[0].mat, id, L, skinColour(Object.values(M.officer)[0].geo, Object.values(M.officer)[0].mat.map, skinTint), wet); if (bare) { geo.addGroup(0, first, 0); geo.addGroup(first, keep.length - first, 1); mat = [mat, sandal(wet)]; }
  cache.set(key, c = { geo, mat }); return c;
}
const f32 = a => { const o = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) o[i * a.itemSize + k] = a.getComponent(i, k); return o; }, ints = a => { const o = new Uint16Array(a.count * 4); for (let i = 0; i < a.count; i++) for (let k = 0; k < 4; k++) o[i * 4 + k] = a.getComponent(i, k); return o; };
// Feet in sandals, taken from the villager's model below the hem.
function feet(lod) {
  const src = M.mundu_man[lod].geo, p = src.attributes.position, map = new Map(), idx = [], ids = [];
  const hem = v => p.getY(v) > .142 || (p.getY(v) > .082 && Math.hypot(Math.abs(p.getX(v)) - .115, p.getZ(v) + .02) > .062); // what is left of the cloth
  for (let i = 0; i < src.index.count; i += 3) { const t = [0, 1, 2].map(k => src.index.getX(i + k)); if (t.some(hem)) continue; for (const v of t) { if (!map.has(v)) { map.set(v, ids.length); ids.push(v); } idx.push(map.get(v)); } }
  const m = ids.length, o = { position: new Float32Array(m * 3), normal: new Float32Array(m * 3), uv: new Float32Array(m * 2), aPart: new Float32Array(m).fill(BOOTS), aArm: new Float32Array(m), color: new Float32Array(m * 3).fill(1), skinIndex: new Uint16Array(m * 4), skinWeight: new Float32Array(m * 4), index: idx };
  ids.forEach((v, i) => { const x = p.getX(v), y = p.getY(v), s = sst(.08, .14, y) * .7, b = x > 0 ? 12 : 15; o.position.set([x, y, p.getZ(v)], i * 3); o.normal.set([src.attributes.normal.getX(v), src.attributes.normal.getY(v), src.attributes.normal.getZ(v)], i * 3); o.uv.set([src.attributes.uv.getX(v), src.attributes.uv.getY(v)], i * 2); o.skinIndex.set([b, b - 1, 0, 0], i * 4); o.skinWeight.set([1 - s, s, 0, 0], i * 4); }); return o;
}
// The mundu: a cloth wrapped once and a bit round the waist, falling to the ankles, with a gold border along the hem and the free edge.
function dhoti(g, P, arm, light) {
  const NT = light ? 44 : 104, NY = light ? 16 : 40, top = 1.052, hem = .105, p = g.attributes.position, A = 24, rows = [1.04, .98, .93, .88, .83, .78];
  const hull = rows.map(y => { const h = new Float32Array(A).fill(.1); for (let i = 0; i < p.count; i++) { if ((P(i) !== SHIRT && P(i) !== LOWER) || arm[i] > .1 || Math.abs(p.getY(i) - y) > .035) continue; const x = p.getX(i), z = p.getZ(i); for (let k = 0; k < A; k++) { const a = k / A * TAU, s = x * Math.sin(a) + z * Math.cos(a), l = Math.hypot(x, z); if (s > l * .955) h[k] = Math.max(h[k], l); } } return h; });
  const body = (a, y) => { const f = ((a / TAU % 1) + 1) % 1 * A, k = Math.floor(f), t = f - k; let r = 0; const q = Math.min(rows.length - 1.001, Math.max(0, (1.04 - y) / .05)), j = Math.floor(q); for (const [w, h] of [[1 - (q - j), hull[j]], [q - j, hull[j + 1]]]) for (const [o, e] of [[-1, .2], [0, .8 - .4 * t], [1, .4 * t + .0], [2, 0]]) r += w * e * h[(k + o + A) % A] / (1.0); return r; };
  const SPAN = TAU + .75, START = -.55, V = NT + 1, m = V * (NY + 1), o = { position: new Float32Array(m * 3), normal: new Float32Array(m * 3), uv: new Float32Array(m * 2), aPart: new Float32Array(m).fill(DHOTI), aArm: new Float32Array(m), color: new Float32Array(m * 3).fill(1), skinIndex: new Uint16Array(m * 4), skinWeight: new Float32Array(m * 4), index: [] };
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NT; i++) {
    const v = j / NY, y = mix(top, hem, v), u = i / NT, a = START + u * SPAN, low = sst(.92, .30, y), k = j * V + i, sx = Math.sin(a), cz = Math.cos(a), skirt = 1 / Math.sqrt((sx / .188) ** 2 + (cz / .150) ** 2);
    let r = mix(body(a, y) + .005 - .004 * sst(1.03, 1.052, y), skirt, sst(.94, .74, y)); r += (Math.sin(a * 7 + .6) * .5 + Math.sin(a * 11 + 2 + v * 1.5) * .35 + Math.sin(a * 17 + 1) * .2) * .0085 * low; r += sst(SPAN - .95, SPAN - .55, u * SPAN) * .010 * sst(1.02, .9, y);
    r += Math.exp(-(((a - START - SPAN + .16) / .10) ** 2)) * .010 * low; o.position.set([sx * r, y + Math.sin(a * 2 + 1) * .006 * low, cz * r - .004], k * 3); o.uv.set([(1 - u) * SPAN * .175, y - hem], k * 2);
    const hip = sst(.84, .99, y), right = sst(-.075, .075, sx * r), shin = sst(.60, .40, y) * .8, B = [[0, hip], [right > .5 ? 10 : 13, (1 - hip) * Math.max(right, 1 - right) * (1 - shin)], [right > .5 ? 13 : 10, (1 - hip) * Math.min(right, 1 - right) * (1 - shin)], [0, 0]]; let W = B;
    if (shin > 0) { const x = Math.max(right, 1 - right), z = 1 - x, a1 = right > .5 ? 10 : 13, b1 = right > .5 ? 13 : 10; W = [[a1, x * (1 - shin)], [a1 + 1, x * shin], [b1, z * (1 - shin)], [b1 + 1, z * shin]]; }
    o.skinIndex.set(W.map(q => q[0]), k * 4); o.skinWeight.set(W.map(q => q[1]), k * 4); if (i < NT && j < NY) o.index.push(k, k + V, k + 1, k + 1, k + V, k + V + 1);
  }
  const t = new THREE.BufferGeometry(); t.setAttribute('position', new THREE.BufferAttribute(o.position, 3)); t.setIndex(o.index); t.computeVertexNormals(); o.normal = t.attributes.normal.array; return o;
}
const wetCode = `float wetE=uWet.x+.018*sin(vRest.x*41.+vRest.z*23.)+.012*sin(vRest.x*97.-vRest.z*61.); float wetK=uWet.y*smoothstep(wetE+.05,wetE-.02,vRest.y);`;
function cloth(src, id, L, skin, wet) {
  const m = src.clone(); m.vertexColors = true; m.metalness = 0; m.roughness = .82; m.shadowSide = THREE.BackSide; m.side = id === 'dhoti' ? THREE.DoubleSide : THREE.FrontSide; if (m.map) m.map.anisotropy = 8; const vec = c => `vec3(${c.map(v => v.toFixed(4)).join()})`;
  m.customProgramCacheKey = () => 'officer-' + id; m.onBeforeCompile = s => {
    eyesOnly(s); s.uniforms.uWet = wet; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPart,aArm; varying vec3 vRest; varying float vPart,vArm; varying vec2 vCl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=position; vPart=aPart; vArm=aArm; vCl=uv;');
    const bare = L.sleeve > 0 ? `smoothstep(${(L.sleeve - .004).toFixed(3)},${(L.sleeve + .002).toFixed(3)},armS)*step(.5,vArm)` : L.sleeve < 0 ? 'max(smoothstep(.30,.36,vArm+(abs(vRest.x)-.165)*3.),1.-smoothstep(.098,.104,length((vRest-vec3(0.,1.535,.028))*vec3(1.,.9,1.))))' : '0.';
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest; varying float vPart,vArm; varying vec2 vCl; uniform vec2 uWet; float bareK;`).replace('#include <color_fragment>', `#include <color_fragment>
      bareK=0.; float isShirt=step(.5,vPart)*step(vPart,1.5),isLow=step(1.5,vPart)*step(vPart,2.5),isWrap=step(8.5,vPart);
      { float ax=abs(vRest.x); vec3 q=vec3(ax,vRest.yz)-vec3(.19,1.44,-.01),d1=vec3(.1996,-.9796,-.0363); float armS=dot(q,d1); bareK=isShirt*(${bare}); ${L.calf ? `bareK=max(bareK,isLow*(1.-smoothstep(${(L.calf - .006).toFixed(3)},${(L.calf - .002).toFixed(3)},vRest.y)));` : ''} }
      diffuseColor.rgb=mix(diffuseColor.rgb,${vec(skin)},bareK);
      ${id === 'swim' ? 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75,.78,.78),(1.-bareK)*isLow*(1.-smoothstep(.012,.015,abs(abs(vRest.x)-.0)*.0+abs(vRest.z+.01)))*step(.14,abs(vRest.x)));' : ''}
      if(isWrap>.5){ float gold=max(1.-smoothstep(.040,.042,vCl.y),1.-smoothstep(.030,.032,vCl.x)); gold=max(gold,(1.-smoothstep(.003,.005,abs(vCl.y-.052)))); float fw=max(fwidth(vCl.x),fwidth(vCl.y)),weave=1.+.05*sin(vCl.x*2400.)*sin(vCl.y*2400.)*(1.-smoothstep(.0004,.0012,fw)); diffuseColor.rgb=mix(vec3(.80,.77,.69),vec3(.56,.36,.10),gold)*weave; }
      ${wetCode} diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.46,.44,.42),vec3(.86),bareK),wetK);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(roughnessFactor,.58,bareK),.34,wetK);')
      .replace('#include <normal_fragment_maps>', 'vec3 plainN=normal;\n#include <normal_fragment_maps>\nnormal=normalize(mix(normal,plainN,max(bareK,step(8.5,vPart))));');
  }; return m;
}
let sandals = null;
function sandal(wet) { if (sandals) return sandals; const m = sandals = M.mundu_man.full.mat.clone(); m.vertexColors = false; m.roughness = .8; m.metalness = 0; m.customProgramCacheKey = () => 'sandals'; m.onBeforeCompile = s => { s.uniforms.uWet = wet; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uWet;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=1.-.35*uWet.y;'); }; return m; }
