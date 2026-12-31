// Pooled particles, tracers and muzzle flashes. Everything sits on layer 1 and never writes depth.
import * as THREE from 'three';
const MAX = 900, V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), M = new THREE.Matrix4();
export class FX {
  constructor(G) {
    this.G = G; this.p = []; const g = this.geo = new THREE.BufferGeometry(); this.pos = new Float32Array(MAX * 3); this.dat = new Float32Array(MAX * 4); this.col = new Float32Array(MAX * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aData', new THREE.BufferAttribute(this.dat, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uH: { value: 900 }, uSun: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(0.3, 0.35, 0.4) } },
      vertexShader: 'attribute vec4 aData; attribute vec3 aCol; uniform float uH; varying vec4 vD; varying vec3 vC; void main(){ vD=aData; vC=aCol; vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; gl_PointSize=min(uH*projectionMatrix[1][1]*.5*aData.x/max(.1,-mv.z),uH*.6); }',
      fragmentShader: `uniform vec3 uSun,uAmb; varying vec4 vD; varying vec3 vC; float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){ vec2 q=gl_PointCoord*2.-1.; float r=length(q); float hot=vD.z; float a; vec3 c;
          if(hot>.5){ a=exp(-r*r*5.)*(1.-smoothstep(.8,1.,r)); gl_FragColor=vec4(vC*a*vD.y,0.); return; }
          float s=vD.w; float m=n(q*2.2+s*17.)*.6+n(q*5.+s*31.)*.4; a=smoothstep(1.,.15,r+(m-.5)*.9)*vD.y; float lit=.55+.45*clamp(-q.y*.8+m-.2,0.,1.); c=vC*(uAmb+uSun*lit); gl_FragColor=vec4(c*a,a); }` });
    const pts = this.points = new THREE.Points(g, this.mat); pts.frustumCulled = false; pts.layers.set(1); pts.renderOrder = 20; G.ctx.scene.add(pts);
    this.tr = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.7, 1.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 24); this.tr.frustumCulled = false; this.tr.layers.set(1); this.tr.instanceMatrix.setUsage(THREE.DynamicDrawUsage); G.ctx.scene.add(this.tr); this.tracers = [];
  }
  add(o) { if (!this.G.visual) return; if (this.p.length >= MAX) this.p.shift(); this.p.push(o); }
  // x,y,z position; s size; g growth; a alpha; l life; hot = additive light
  puff(x, y, z, vx, vy, vz, s, g, a, l, c, hot = 0, grav = 0) { this.add({ x, y, z, vx, vy, vz, s, g, a, l, t: 0, c, hot, grav, seed: Math.random() }); }
  dust(x, y, z, s = 1, n = 1) { for (let i = 0; i < n; i++) this.puff(x + r(0.3), y, z + r(0.3), r(0.8), 0.5 + Math.random() * 0.7, r(0.8), 0.5 * s, 1.5 * s, 0.34, 1.5 + Math.random(), C.dust); }
  smoke(x, y, z, s = 1, tint) { this.puff(x + r(0.15), y, z + r(0.15), r(0.4), 0.9, r(0.4), 0.35 * s, 1.1 * s, 0.32, 2.2, tint ? C.red : C.smoke); }
  splash(x, y, z, s = 1, vx = 0, vz = 0) { if (this.G.visual) this.G.world.water.splash(x, z, s, vx, vz); }
  spark(x, y, z) { this.puff(x, y, z, r(3), 1.4 + Math.random() * 3, r(3), 0.05, 0, 9, 0.5, C.hot, 1, 9); }
  sparks(p, d) { for (let i = 0; i < 9; i++) this.puff(p.x, p.y, p.z, -d.x * 3 + r(4), 1 + Math.random() * 3, -d.z * 3 + r(4), 0.05, 0, 10, 0.35, C.hot, 1, 9); }
  impact(p, d, surf) { if (surf === 'water' && p.y < 0.5) return this.splash(p.x, 0, p.z, 0.7); this.dust(p.x - d.x * 0.1, p.y, p.z - d.z * 0.1, 0.55, 3); for (let i = 0; i < 4; i++) this.puff(p.x, p.y, p.z, -d.x * 2 + r(2.5), 1.5 + Math.random() * 2, -d.z * 2 + r(2.5), 0.06, 0, 0.9, 0.6, C.dirt, 0, 9); }
  muzzle(p, d) { this.puff(p.x, p.y, p.z, d.x, d.y, d.z, 0.34, 0.2, 3.5, 0.05, C.flash, 1); this.puff(p.x + d.x * 0.2, p.y + d.y * 0.2, p.z + d.z * 0.2, d.x * 2, 0.5, d.z * 2, 0.15, 0.6, 0.22, 0.8, C.smoke); }
  tracer(a, b) { if (!this.G.visual) return; const L = a.distanceTo(b); if (L < 4) return; if (this.tracers.length > 22) this.tracers.shift(); this.tracers.push({ a: a.clone(), d: b.clone().sub(a).normalize(), L, s: 2 }); }
  update(dt) {
    const { ctx } = this.G, P = this.p; let k = 0; const su = ctx.sun; this.mat.uniforms.uH.value = ctx.renderer.domElement.height || 900; const i = Math.min(su.light?.intensity ?? 2, 6) * 0.22; this.mat.uniforms.uSun.value.copy(su.color).multiplyScalar(i); this.mat.uniforms.uAmb.value.setRGB(0.32, 0.36, 0.42).multiplyScalar(0.14 + 0.86 * (1 - su.night)); const wx = ctx.wind.dir.value.x * ctx.wind.strength.value, wz = ctx.wind.dir.value.y * ctx.wind.strength.value;
    for (let j = 0; j < P.length; j++) { const o = P[j]; o.t += dt; if (o.t >= o.l) continue; const dr = Math.exp(-(o.grav ? 0.4 : 1.5) * dt); o.vx = o.vx * dr + (o.grav ? 0 : wx * 0.7 * dt); o.vz = o.vz * dr + (o.grav ? 0 : wz * 0.7 * dt); o.vy = (o.vy - o.grav * dt) * dr; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; const f = o.t / o.l; P[k] = o; this.pos.set([o.x, o.y, o.z], k * 3); this.dat.set([o.s + o.g * Math.sqrt(f), o.a * (1 - f) * Math.min(1, o.t * 12 + (o.hot ? 1 : 0.1)), o.hot, o.seed], k * 4); this.col.set(o.c, k * 3); k++; }
    P.length = k; this.geo.setDrawRange(0, k); this.points.visible = k > 0; for (const a of ['position', 'aData', 'aCol']) this.geo.attributes[a].needsUpdate = true;
    let n = 0; this.tracers = this.tracers.filter(t => { t.s += 340 * dt; if (t.s - 9 > t.L) return false; const e = Math.min(t.s, t.L), b = Math.max(0, t.s - 9), l = e - b; V.copy(t.a).addScaledVector(t.d, (e + b) / 2); Q.setFromUnitVectors(Z, t.d); this.tr.setMatrixAt(n++, M.compose(V, Q, S.set(0.022, 0.022, Math.max(l, 0.1)))); return true; }); this.tr.count = n; this.tr.visible = n > 0; this.tr.instanceMatrix.needsUpdate = true;
  }
}
const r = s => (Math.random() - 0.5) * 2 * s;
const C = { dust: [0.55, 0.36, 0.24], smoke: [0.5, 0.5, 0.5], red: [0.75, 0.3, 0.22], water: [0.8, 0.86, 0.9], dirt: [0.2, 0.12, 0.07], hot: [1, 0.55, 0.18], flash: [1, 0.72, 0.35] };
