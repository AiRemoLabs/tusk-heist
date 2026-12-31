// Fullscreen pass helper + GPU timers.
import * as THREE from 'three';

const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam = new THREE.Camera();
const VS = `in vec3 position; out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
const HEAD = `precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DShadow;
in vec2 vUv; out vec4 o;
`;

export class Pass {
  // uniforms: { name: value | {value} }. Objects holding `value` are shared by reference.
  constructor(frag, uniforms = {}, { defines = {}, vs = VS } = {}) {
    const u = {};
    for (const k in uniforms) { const v = uniforms[k]; u[k] = v && typeof v === 'object' && 'value' in v && !v.isTexture ? v : { value: v }; }
    this.u = u;
    this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: HEAD + frag, uniforms: u, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });
    const m = new THREE.Mesh(geo, this.mat); m.frustumCulled = false; m.matrixAutoUpdate = false;
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.add(m);
  }
  define(k, v) { if (this.mat.defines[k] !== v) { this.mat.defines[k] = v; this.mat.needsUpdate = true; } }
  blend(mode) { this.mat.blending = mode; this.mat.transparent = mode !== THREE.NoBlending; return this; }
  render(renderer, target = null, layer = 0) {
    const ac = renderer.autoClear, sh = renderer.shadowMap.needsUpdate;
    renderer.autoClear = false; renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(target, layer); renderer.render(this.scene, cam);
    renderer.autoClear = ac; renderer.shadowMap.needsUpdate = sh;
  }
}

export function rt(w, h, o = {}) {
  return new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, ...o });
}

// Per-pass GPU cost. Timer queries on tiled GPUs (Metal) cover whole command buffers, so only the full frame is timed with one.
// Single passes are measured on request: one frame runs each pass several times between hard syncs.
export class GpuTimers {
  constructor(gl) { this.gl = gl; this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.q = null; this.busy = false; this.ms = {}; this.want = false; this.probing = false; this.last = -1e9; this.px = new Uint8Array(4); }
  sync(target) { const gl = this.gl; if (target) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, this.pf ??= new Float32Array(4)); else gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.px); }   // reads the bound target, which waits for the work that wrote it
  frameBegin() {
    this.probing = this.want; this.want = false; if (this.probing) { this.last = performance.now(); return; }
    if (!this.ext) return; const gl = this.gl; this.q ??= gl.createQuery();
    if (this.busy) { if (!gl.getQueryParameter(this.q, gl.QUERY_RESULT_AVAILABLE)) return; const v = gl.getQueryParameter(this.q, gl.QUERY_RESULT) / 1e6; this.busy = false; if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT) && v < 500) this.ms.frame = this.ms.frame === undefined ? v : this.ms.frame * .9 + v * .1; }
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.q); this.busy = this.open = true;
  }
  frameEnd() { if (this.open) { this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.open = false; } this.probing = false; }
  run(name, fn, renderer, n = 6) {
    if (!this.probing) return fn();
    fn(); this.sync(renderer.getRenderTarget()); const t = performance.now(); for (let i = 0; i < n; i++) { fn(); this.sync(renderer.getRenderTarget()); } this.ms[name] = +((performance.now() - t) / n).toFixed(3);
  }
  read(maxAge = 3000) { if (performance.now() - this.last > maxAge) this.want = true; const { frame, ...p } = this.ms; return { ...p, total: Object.values(p).reduce((a, b) => a + b, 0), frame: frame ?? 0 }; }
}
