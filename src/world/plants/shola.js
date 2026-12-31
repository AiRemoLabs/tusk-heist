// Shola pattern: above about 180 m, trees stand in dense groves inside folds and hollows; tops and open slopes are grass.
// The grass mask is the terrain material's own `high` term, drawn once to an 8 m grid and read back, so groves sit on the dark ground.
import * as THREE from 'three';
import { clamp, smooth, lerp } from './shared.js';
import { renderInto } from './atlas.js';

const N = 1024, SIZE = 8192;
function bakeOpen({ terrain, renderer }) {
  const sh = { uniforms: {}, vertexShader: '', fragmentShader: '' };
  try { terrain.material.onBeforeCompile(sh, renderer); } catch { /* checked below */ }
  const u = sh.uniforms; if (!u.tNoise || !u.tNF || !u.tHF) return null;
  const rt = new THREE.WebGLRenderTarget(N, N, { depthBuffer: false }), cam = new THREE.Camera(), sc = new THREE.Scene();
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, uniforms: { tH: u.tH, tHF: u.tHF, tN: u.tN, tNF: u.tNF, tMask: u.tMask, tNoise: u.tNoise },
    vertexShader: 'in vec3 position; out vec2 v; void main(){ v=position.xy*4096.; gl_Position=vec4(position,1.); }',
    fragmentShader: /* glsl */`precision highp float; in vec2 v; out vec4 o; uniform highp sampler2D tH,tHF,tN,tNF,tMask,tNoise;
      void main(){ vec2 p=v; bool nr=max(abs(p.x),abs(p.y))<1013.; vec2 a=(p+1024.)/2048., b=(p+4096.)/8192.;
        float h=nr?textureLod(tH,a,0.).r:textureLod(tHF,b,0.).r; vec4 n=nr?textureLod(tN,a,0.):textureLod(tNF,b,0.); float flow=nr?textureLod(tMask,a,0.).a:n.w, sky=n.z;
        float slope=1.-sqrt(max(1.-dot(n.xy,n.xy),.0025)); vec4 m2=textureLod(tNoise,p/311.+.3,0.), m3=textureLod(tNoise,p/1370.+.6,0.);
        o=vec4(smoothstep(185.,250.,h+95.*(m2.x-.5)+70.*(m3.y-.5)-170.*(1.-sky)-105.*flow-90.*smoothstep(.12,.3,slope)),sky,flow,1.); }` });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); q.frustumCulled = false; sc.add(q); renderInto(renderer, rt, sc, cam);
  const px = new Uint8Array(N * N * 4), out = new Uint8Array(N * N); renderer.readRenderTargetPixels(rt, 0, 0, N, N, px); for (let i = 0; i < out.length; i++) out[i] = px[i * 4];
  rt.dispose(); mat.dispose(); q.geometry.dispose(); return out;
}

export function createShola(ctx, H, vnoise) {
  const M = bakeOpen(ctx), at = (x, z) => { if (!M) return 0.5; const i = clamp((x + SIZE / 2) / 8 - 0.5, 0, N - 1.001), j = clamp((z + SIZE / 2) / 8 - 0.5, 0, N - 1.001), a = i | 0, b = j | 0, u = i - a, v = j - b, k = b * N + a; return lerp(lerp(M[k], M[k + 1], u), lerp(M[k + N], M[k + N + 1], u), v) / 255; };
  // height above the mean of four points R metres away: positive on crests, negative in hollows
  const convex = (x, z, h, R) => h - (H(x + R, z) + H(x - R, z) + H(x, z + R) + H(x, z - R)) / 4;
  // 1: closed forest, 0: open grass. Below ~150 m it is always 1.
  const grove = (x, z, h) => {
    const k = smooth(145, 182, h + (vnoise(x / 70 + 13, z / 70) - 0.5) * 36); if (k <= 0) return 1;
    const c2 = convex(x, z, h, 75); if (c2 >= 9) return 1 - k; const o = at(x, z); if (o >= 0.7 && c2 > -3) return 1 - k;
    const c1 = convex(x, z, h, 26), rag = (vnoise(x / 21 + 5, z / 21 + 60) - 0.5) * 0.5;
    const fold = smooth(0.7, 0.3, o) * smooth(3, -0.5, c1) * smooth(9, -1, c2), hollow = smooth(-3, -11, c2) * smooth(1.5, -1, c1);
    const g = clamp(Math.max(fold, hollow)); return lerp(1, clamp(g + rag * smooth(0, 0.35, g) * smooth(1, 0.65, g)), k);
  };
  return { at, convex, grove, baked: !!M };
}
