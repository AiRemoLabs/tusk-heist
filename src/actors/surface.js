// Procedural detail textures and a shader patch: triplanar gradients sampled in rest (bind) space, so skinned meshes need no UVs.
import * as THREE from 'three';
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const mod = (a, n) => ((a % n) + n) % n;
function vnoise(x, y, per, s) { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10); const a = mod(i, per), b = mod(j, per), c = (a + 1) % per, d = (b + 1) % per; return (hash(a, b, s) * (1 - u) + hash(c, b, s) * u) * (1 - v) + (hash(a, d, s) * (1 - u) + hash(c, d, s) * u) * v; }
function fbm(x, y, per, oct, s) { let a = .5, r = 0, t = 0; for (let o = 0; o < oct; o++) { r += a * vnoise(x * per, y * per, per, s + o); t += a; a *= .5; per *= 2; } return r / t; }
const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

// RG = slope (0.5 centred), B = height, A = extra
function bake(N, slope, hf, af) {
  const H = new Float32Array(N * N), d = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[i + j * N] = hf(i / N, j / N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const q = i + j * N, x = H[(i + 1) % N + j * N] - H[(i + N - 1) % N + j * N], y = H[i + ((j + 1) % N) * N] - H[i + ((j + N - 1) % N) * N];
    d[q * 4] = 128 + Math.max(-127, Math.min(127, x * slope)); d[q * 4 + 1] = 128 + Math.max(-127, Math.min(127, y * slope)); d[q * 4 + 2] = Math.max(0, Math.min(255, H[q] * 255)); d[q * 4 + 3] = 255 * af(i / N, j / N);
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
let _hide, _noise;
export const hideTex = () => _hide ||= bake(512, 300, (u, v) => {
  const wx = (fbm(u, v, 6, 3, 11) - .5) * .09, wy = (fbm(u, v, 6, 3, 31) - .5) * .09, x = u + wx, y = v + wy;
  const p = (f1, f2, w) => ss(0, w, f2 - f1);
  const W1 = tw(x, y, 13, 18, 5), W2 = tw(x, y, 34, 44, 9);
  return .58 * p(W1[0], W1[1], .34) + .24 * p(W2[0], W2[1], .4) + .18 * fbm(u, v, 24, 3, 77);
}, (u, v) => fbm(u, v, 5, 6, 51));
function tw(x, y, px, py, s) { const X = x * px, Y = y * py, i = Math.floor(X), j = Math.floor(Y); let a = 9, b = 9; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const A = mod(i + p, px), B = mod(j + q, py), dx = i + p + .5 + (hash(A, B, s) - .5) * .9 - X, dy = j + q + .5 + (hash(A, B, s + 7) - .5) * .9 - Y, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; } else if (d < b) b = d; } return [Math.sqrt(a), Math.sqrt(b)]; }
export const noiseTex = () => _noise ||= bake(512, 700, (u, v) => fbm(u, v, 4, 7, 3), (u, v) => fbm(u, v, 9, 5, 23));

export const GLSL = /* glsl */`
varying vec3 vRest; varying vec3 vRestN; varying vec4 vAux;
uniform sampler2D tHide, tNoise;
vec3 triW(vec3 n){ n = pow(abs(n), vec3(4.)); return n/(n.x+n.y+n.z); }
// returns gradient in rest space (per unit slope), h and extra
vec3 tri(sampler2D t, vec3 p, vec3 w, float s, out vec2 ha){
  p *= s; vec4 a = texture2D(t,p.zy), b = texture2D(t,p.xz), c = texture2D(t,p.xy); ha = a.zw*w.x+b.zw*w.y+c.zw*w.z;
  a.xy = a.xy*2.-1.004; b.xy = b.xy*2.-1.004; c.xy = c.xy*2.-1.004;
  return vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c.x,c.y,0.)*w.z; }
vec4 triV(sampler2D t, vec3 p, vec3 w, float s){ p*=s; return texture2D(t,p.zy)*w.x+texture2D(t,p.xz)*w.y+texture2D(t,p.xy)*w.z; }
vec3 bendN(vec3 N, vec3 g){
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), rx = dFdx(vRest), ry = dFdy(vRest);
  vec3 R1 = cross(py,N), R2 = cross(N,px); float det = dot(px,R1);
  vec3 sg = sign(det)*(dot(g,rx)*R1+dot(g,ry)*R2); return normalize(abs(det)*N - sg); }
float sat(float x){ return clamp(x,0.,1.); }
`;
// code: { head, color, rough, metal, normal, emissive, ao } GLSL snippets. Variables: col (vec3), rough, metal, grad (vec3 rest slope), AO.
export function surfaceMaterial(params, code, uniforms = {}, key = '') {
  const { physical, ...rest } = params, m = new (physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)(rest);
  m.userData.u = uniforms;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tHide: { value: hideTex() }, tNoise: { value: noiseTex() } }, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aux; varying vec3 vRest; varying vec3 vRestN; varying vec4 vAux;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vRestN = normal; vAux = aux;' + (code.vertex || ''));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n#define SURF').replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + GLSL + (code.head || ''))
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 col = diffuseColor.rgb, grad = vec3(0.), glow = vec3(0.); float rgh = roughness, met = metalness, AO = vAux.x; vec3 tw = triW(vRestN);
        ${code.main} diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rgh, .04, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = met;')
      .replace('#include <normal_fragment_maps>', 'normal = bendN(normal, grad);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= AO; reflectedLight.indirectSpecular *= AO*AO; reflectedLight.directDiffuse *= mix(1., AO, .35); reflectedLight.directSpecular *= mix(1., AO, .6);' + (code.post || ''));
  };
  m.customProgramCacheKey = () => 'surf' + key; return m;
}
