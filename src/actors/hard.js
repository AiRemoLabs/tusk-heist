// Hard-surface kit: chamfered boxes, plates, lofts, and one "finish" shader (paint, metal, rubber, wood ...) chosen per vertex, so a machine is one draw call.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { surfaceMaterial } from './surface.js';
export const ID = { paint: 0, steel: 1, black: 2, rubber: 3, leather: 4, wood: 5, lamp: 6, tail: 7, chrome: 8, seat: 9, amber: 10, blue: 11, paint2: 12, canvas: 13, white: 14 };
const bufGeo = (p, n, i) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(i); return g; };
// chamfered box, 24 vertices, face normals kept flat so the chamfer catches light
export function box(w, h, d, b = .006) {
  b = Math.min(b, w * .49, h * .49, d * .49); const H = [w / 2, h / 2, d / 2], p = [], n = [], idx = [], id = {};
  for (let a = 0; a < 3; a++) for (const s of [1, -1]) { const u = (a + 1) % 3, v = (a + 2) % 3, q = []; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const P = [0, 0, 0], N = [0, 0, 0]; P[a] = s * H[a]; P[u] = x * (H[u] - b); P[v] = y * (H[v] - b); N[a] = s; const c = [0, 0, 0]; c[a] = s; c[u] = x; c[v] = y; id[a + ':' + c] = p.length / 3; q.push(p.length / 3); p.push(...P); n.push(...N); } s > 0 ? idx.push(q[0], q[1], q[2], q[0], q[2], q[3]) : idx.push(q[0], q[2], q[1], q[0], q[3], q[2]); }
  const tri = (a, b2, c) => { const A = [0, 1, 2].map(k => p[b2 * 3 + k] - p[a * 3 + k]), B = [0, 1, 2].map(k => p[c * 3 + k] - p[a * 3 + k]), N = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]]; const o = N[0] * p[a * 3] + N[1] * p[a * 3 + 1] + N[2] * p[a * 3 + 2]; o > 0 ? idx.push(a, b2, c) : idx.push(a, c, b2); };
  for (let a = 0; a < 3; a++) { const u = (a + 1) % 3, v = (a + 2) % 3; for (const x of [1, -1]) for (const y of [1, -1]) { const c = z => { const r = [0, 0, 0]; r[a] = z; r[u] = x; r[v] = y; return r; }; const A = id[u + ':' + c(1)], B = id[u + ':' + c(-1)], C = id[v + ':' + c(1)], D = id[v + ':' + c(-1)]; tri(A, B, C); tri(B, D, C); } }
  for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) { const c = [x, y, z]; tri(id['0:' + c], id['1:' + c], id['2:' + c]); }
  const g = bufGeo(p, n, idx); g.userData.edge = 1; return g;
}
export const cyl = (a, b, h, s = 16, open = false) => new THREE.CylinderGeometry(a, b, h, s, 1, open);
// rounded cylinder along x by lathe: prof [[r,x]..]
export const lathe = (prof, seg = 28) => { const g = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(Math.max(p[0], 1e-4), p[1])), seg); g.rotateZ(-Math.PI / 2); return g; };
export function pipe(pts, r, sides = 8, segs) { return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal'), segs || pts.length * 4, r, sides); }
// grid surface f(u,v)
export function surf(nu, nv, f, flip = false) { const p = [], i = [], U = nu + 1; for (let b = 0; b <= nv; b++) for (let a = 0; a <= nu; a++) p.push(...f(a / nu, b / nv)); for (let b = 0; b < nv; b++) for (let a = 0; a < nu; a++) { const q = a + b * U; flip ? i.push(q, q + U + 1, q + 1, q, q + U, q + U + 1) : i.push(q, q + 1, q + U + 1, q, q + U + 1, q + U); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i); g.computeVertexNormals(); return g; }
// superellipse rings along z: [z, y, halfW, halfH, x=0]
export function loft(R, sides = 16, e = 2.4, cap = true) {
  const pw = t => Math.sign(t) * Math.abs(t) ** (2 / e), K = cap ? [[...R[0].slice(0, 2), 0, 0, R[0][4] || 0], ...R, [...R[R.length - 1].slice(0, 2), 0, 0, R[R.length - 1][4] || 0]] : R;
  const g = surf(sides, K.length - 1, (u, v) => { const r = K[Math.round(v * (K.length - 1))], a = u * Math.PI * 2; return [(r[4] || 0) + pw(Math.cos(a)) * r[2], r[1] + pw(Math.sin(a)) * r[3], r[0]]; });
  const n = g.attributes.normal, U = sides + 1; for (let k = 0; k < K.length; k++) { const a = k * U, b = a + sides; const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; for (const q of [a, b]) n.setXYZ(q, x / l, y / l, z / l); } return g;
}
// plate from an outline in (z,y), thickness along x centred on x0
export function plate(pts, x0, t, bevel = .006, holes = []) { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p))); for (const h of holes) s.holes.push(h); const g = new THREE.ExtrudeGeometry(s, { depth: t - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 10 }); g.translate(0, 0, -t / 2 + bevel).rotateY(-Math.PI / 2).translate(x0, 0, 0); g.userData.edge = 1; return g; }
// front plate from an outline in (x,y), thickness along z
export function plateF(pts, z0, t, bevel = .006, holes = []) { return plate(pts, 0, t, bevel, holes).rotateY(Math.PI / 2).translate(0, 0, z0); }
// tag a geometry with a finish; mud adds dirt, ao darkens
export function solid(g, name, { mud = 0, ao = 1, wear } = {}) {
  if (!g.index) { const n = g.attributes.position.count; g.setIndex(Array.from({ length: n }, (_, i) => i)); }
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); g.clearGroups();
  const N = g.attributes.normal, n = N.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const m = Math.max(Math.abs(N.getX(i)), Math.abs(N.getY(i)), Math.abs(N.getZ(i))); a[i * 4] = ao; a[i * 4 + 1] = ID[name]; a[i * 4 + 2] = wear ?? (g.userData.edge ? (m < .93 ? .75 : 0) : .1); a[i * 4 + 3] = mud; } g.setAttribute('aux', new THREE.BufferAttribute(a, 4)); return g;
}
export const mergeSolid = list => { for (const g of list) g.userData = {}; return mergeGeometries(list); };
export const mirrorX = g => { const m = g.clone(); if (!m.index) m.setIndex(Array.from({ length: m.attributes.position.count }, (_, i) => i)); m.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1)); const i = m.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k + 1]; i[k + 1] = i[k + 2]; i[k + 2] = t; } return m; };
const MAIN = /* glsl */`
  float id = floor(vAux.y + .5); vec3 p = vRest; vec2 h1, h2; vec3 g1 = tri(tNoise, p, tw, 1.1, h1), g2 = tri(tNoise, p + 2.3, tw, 6.5, h2); float e = vAux.z, mudA = vAux.w; bool dusty = true;
  vec3 dustC = vec3(.235,.130,.075), mudC = vec3(.105,.058,.034);
  if (id < .5 || (id > 11.5 && id < 12.5)) { vec3 P = id < .5 ? uPaint : uPaint2; col = P * mix(.86, 1.08, h1.x); rgh = mix(.34, .56, h2.x*.7 + h1.y*.3); met = 0.;
    float w0 = h2.y*.40 + h1.y*.42 + e*.27 - .075 + uWear*.08, ch = smoothstep(.62,.72, w0), prim = smoothstep(.57,.66, w0); col = mix(col, vec3(.16,.075,.045), prim*.8); col = mix(col, vec3(.42,.40,.38), ch); met = ch*.9; rgh = mix(rgh, .42, ch); grad = g2*.05 + g1*.012; grad += g2*prim*(1.-ch)*.2;
    float scr = smoothstep(.03,.0,abs(fract(p.y*7.+p.z*1.3+h1.x*.8)-.5))*smoothstep(.62,.70,h1.y); col = mix(col, col*1.35+.02, scr*.4); }
  else if (id < 1.5) { col = mix(vec3(.18,.175,.17), vec3(.33,.32,.31), h2.x); met = .85; rgh = mix(.34,.62,h2.y); float r = smoothstep(.58,.74,h1.y+h2.y*.12)*uWear; col = mix(col, vec3(.13,.055,.026), r); met *= 1.-r; rgh = mix(rgh,.9,r); grad = g2*.06; }
  else if (id < 2.5) { col = mix(vec3(.014,.0145,.015), vec3(.026,.026,.027), h2.x); col = mix(col, vec3(.16), e*smoothstep(.55,.68,h2.y)*.6); rgh = mix(.42,.6,h2.y); grad = g2*.05; }
  else if (id < 3.5) { col = mix(vec3(.018,.017,.0165), vec3(.034,.032,.030), h2.x); rgh = .86; grad = g2*.2; }
  else if (id < 4.5) { col = mix(vec3(.05,.026,.014), vec3(.11,.060,.032), h2.x); rgh = .6; vec2 q; grad = tri(tHide,p,tw,9.,q)*.15; dusty = false; }
  else if (id < 5.5) { vec4 gr = triV(tNoise, p*vec3(9.,9.,.8), tw, 1.6); float f = fract(gr.x*5. + gr.z*3. + p.y*22.); col = mix(vec3(.13,.052,.021), vec3(.27,.125,.052), smoothstep(.0,.5,f)*smoothstep(1.,.6,f)*.7 + h2.x*.3); col = mix(col, col*.45, smoothstep(.55,.7,h1.y)*.5); rgh = mix(.38,.6,h2.y); grad = g2*.05; dusty = false; }
  else if (id < 6.5) { vec3 q = p*150.; float rib = .5+.5*sin(q.x); col = vec3(.62,.64,.65)*mix(.7,1.,rib); rgh = .08; met = .55; grad = vec3(cos(q.x)*.35,0.,0.); glow = vec3(1.,.86,.62)*uLights.x*9.; dusty = uLights.x < .5; }
  else if (id < 7.5) { col = vec3(.30,.012,.008); rgh = .16; vec3 q = p*300.; grad = vec3(cos(q.x),cos(q.y),0.)*.2; glow = vec3(1.,.02,.008)*(uLights.x*.55 + uLights.y*5.); }
  else if (id < 8.5) { col = vec3(.62,.61,.59); met = 1.; rgh = mix(.12,.34,h2.y); }
  else if (id < 9.5) { col = mix(vec3(.030,.027,.024), vec3(.060,.052,.044), h2.x); rgh = .62; vec2 q; grad = tri(tHide,p,tw,5.,q)*.22 + g1*.12; }
  else if (id < 10.5) { col = vec3(.55,.19,.02); rgh = .18; glow = vec3(1.,.38,.03)*uLights.x*.7; }
  else if (id < 11.5) { col = p.x > 0. ? vec3(.02,.06,.35) : vec3(.40,.02,.015); rgh = .12; float ph = step(.5, fract(uLights.w*2.2 + (p.x > 0. ? 0. : .5))); glow = (p.x > 0. ? vec3(.05,.18,1.) : vec3(1.,.04,.03))*uLights.z*ph*7.; }
  else if (id < 13.5) { col = mix(vec3(.12,.10,.065), vec3(.19,.16,.10), h1.x) * mix(.8,1.1,h2.y); rgh = .93; grad = g1*.3 + g2*.25; float w = sat(1.2-length(fwidth(p))*400.); grad += (cos(p.yzx*1400.))*.12*w; }
  else { col = vec3(.60,.59,.55)*mix(.8,1.,h1.x); rgh = .5; }
  if (dusty) { float up = smoothstep(.3,.95,normalize(vRestN).y); float d = sat(up*.30*smoothstep(.3,.65,h1.x) + mudA*.25)*uDirt; col = mix(col, dustC*mix(.7,1.1,h2.x), d); rgh = mix(rgh,.95,d); met *= 1.-d;
    float m = smoothstep(.62,.70, mudA*.62 + h1.y*.34 + h2.y*.22 - .06)*uDirt; m = max(m, smoothstep(.695,.72,h2.y*.75 + h1.y*.45 - .1 + mudA*.10)*step(.15,mudA)*uDirt); m = min(m,1.); col = mix(col, mudC*mix(.75,1.25,h2.x), m*.93); rgh = mix(rgh,.97,m); met *= 1.-m; grad = mix(grad, g2*.4, m*.8); glow *= 1.-m*.6; }
  col *= mix(.35, 1., AO);`;
const pool = {};
export function finish(kind, o = {}) {
  const make = () => surfaceMaterial({ color: 0xffffff, roughness: .5, metalness: 0, side: THREE.DoubleSide }, { head: 'uniform vec3 uPaint, uPaint2; uniform float uWear, uDirt; uniform vec4 uLights;', main: MAIN },
    { uPaint: { value: new THREE.Color(o.paint || '#444') }, uPaint2: { value: new THREE.Color(o.paint2 || '#333') }, uWear: { value: o.wear ?? .4 }, uDirt: { value: o.dirt ?? 0 }, uLights: { value: new THREE.Vector4(o.on ? 1 : 0, 0, 0, 0) } }, 'fin');
  if (kind === 'tool') return pool.tool ||= make(); if (kind === 'torchOn') { o.on = 1; return pool.torch ||= make(); } return make();
}
