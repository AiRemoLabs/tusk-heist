// Shared dev setup: real terrain and pipeline when present, stand-ins otherwise.
import * as THREE from 'three';
import * as layout from '/src/core/layout.js';
import { Colliders } from '/src/core/colliders.js';
const Q = new URLSearchParams(location.search);
export async function setup() {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.NoToneMapping; document.body.append(renderer.domElement); renderer.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.25, 5000);
  const ctx = { renderer, scene, camera, layout, colliders: new Colliders(), sun: { dir: new THREE.Vector3(0.55, 0.35, 0.6).normalize(), color: new THREE.Color(1, 0.85, 0.65), night: 0 }, wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(0.8, 0.6) }, strength: { value: 0.5 } }, disturbers: [], quality: { level: Q.get('q') || 'high', pixelRatio: 1 }, events: new EventTarget(), env: null };
  let mod = null; if (!Q.has('fake')) try { mod = await import('/src/world/terrain.js'); } catch (e) { console.warn('terrain stand-in', e.message); }
  if (mod) { ctx.terrain = await mod.createTerrain(ctx); ctx.scene.add(ctx.terrain.object); } else ctx.terrain = await fakeTerrain(ctx);
  let pipe = null; if (!Q.has('fake') && !Q.has('nopipe')) try { pipe = await import('/src/render/pipeline.js'); } catch (e) { console.warn('pipeline stand-in', e.message); }
  if (pipe) { ctx.pipeline = pipe.createPipeline(ctx); ctx.pipeline.setTime(Q.get('t') || 'golden', 0); } else fakeLight(ctx);
  return ctx;
}
async function fakeTerrain(ctx) {
  const h = new Float32Array(await (await fetch('/terrain/height.bin')).arrayBuffer()), N = 1025, C = 2048 / N;
  const at = (x, z) => { const u = Math.min(N - 1.001, Math.max(0, (x + 1024) / C - 0.5)), v = Math.min(N - 1.001, Math.max(0, (z + 1024) / C - 0.5)), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * N + i; return (h[k] * (1 - f) + h[k + 1] * f) * (1 - g) + (h[k + N] * (1 - f) + h[k + N + 1] * f) * g; };
  const heightTex = new THREE.DataTexture(h, N, N, THREE.RedFormat, THREE.FloatType); heightTex.minFilter = heightTex.magFilter = THREE.LinearFilter; heightTex.needsUpdate = true; ctx.renderer.getContext().getExtension('OES_texture_float_linear');
  const g = new THREE.PlaneGeometry(2048, 2048, 700, 700).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, at(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: new THREE.Color(0.075, 0.075, 0.035), roughness: 1 })); m.receiveShadow = true; ctx.scene.add(m);
  const mk = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); mk.needsUpdate = true;
  const roads = ctx.layout.ROADS.map(r => ({ k: r.kind, w: r.width / 2, p: ctx.layout.samplePath(r.points, 6) }));
  return { object: m, heightAt: at, normalAt: (x, z, o = new THREE.Vector3()) => o.set(at(x - 1, z) - at(x + 1, z), 2, at(x, z - 1) - at(x, z + 1)).normalize(), surfaceAt: (x, z) => at(x, z) < 0 ? 'water' : roads.some(r => ctx.layout.nearestOnPath(r.p, x, z).d < r.w) ? 'dirt' : 'grass', heightTex, maskTex: mk, update() {} };
}
function fakeLight(ctx) {
  const { scene, sun, renderer } = ctx, l = sun.light = new THREE.DirectionalLight(sun.color, 6); l.castShadow = true; l.shadow.mapSize.set(4096, 4096); const c = l.shadow.camera; c.left = c.bottom = -70; c.right = c.top = 70; c.near = 1; c.far = 900; l.shadow.normalBias = 0.05; scene.add(l, l.target); renderer.shadowMap.enabled = true;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { s: { value: sun.dir } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 d;uniform vec3 s;void main(){vec3 n=normalize(d);vec3 c=mix(vec3(.75,.72,.62),vec3(.18,.34,.65),pow(max(n.y,0.),.5));if(n.y<0.)c=vec3(.12,.11,.07);c+=vec3(1.,.75,.4)*pow(max(dot(n,s),0.),40.)*1.5;gl_FragColor=vec4(c*1.0,1.);}' })); scene.add(sky);
  const es = new THREE.Scene(); es.add(sky.clone()); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, 0, 1, 5000).texture;
  const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType }); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, uniforms: { t: { value: rt.texture } }, vertexShader: 'in vec3 position;out vec2 u;void main(){u=position.xy*.5+.5;gl_Position=vec4(position,1.);}', fragmentShader: 'precision highp float;in vec2 u;out vec4 o;uniform sampler2D t;void main(){vec3 c=texture(t,u).rgb*.9;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);o=vec4(pow(c,vec3(1./2.2)),1.);}' })); q.frustumCulled = false; const qs = new THREE.Scene(); qs.add(q);
  ctx.fakeRender = () => { l.target.position.copy(ctx.camera.position); l.position.copy(ctx.camera.position).addScaledVector(sun.dir, 400); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, ctx.camera); ctx.stats = { ...renderer.info.render }; renderer.setRenderTarget(null); renderer.render(qs, new THREE.Camera()); };
}
export function view(ctx, x, z, up, tx, tz, tup) { const h = (a, b) => ctx.terrain.heightAt(a, b); ctx.camera.position.set(x, h(x, z) + up, z); ctx.camera.lookAt(tx, h(tx, tz) + tup, tz); ctx.camera.updateMatrixWorld(); }
export const VIEWS = {
  trail: [-262, -50, 1.7, -330, -75, 3], forest: [-560, -230, 1.7, -500, -300, 4], village: [-200, 545, 1.8, -300, 470, 5], bank: [-250, 212, 1.8, -330, 175, 2], ford: [-420, 226, 2.0, -420, 160, 2], ridge: [30, -10, 6, 60, -400, 30], canopy: [560, -340, 60, -200, -700, 0], sunward: [-120, 330, 1.8, -20, 440, 8], farm: [-190, 380, 2.2, -90, 440, 3], lake: [720, 160, 3, 850, 40, 6], town: [470, 600, 2, 600, 560, 8],
};
