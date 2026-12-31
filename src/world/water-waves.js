// GPU-baked water data: tiling wave maps (sum of 88 waves with real dispersion), a foam texture,
// and an interactive ripple/foam simulation in a window that follows the camera.
import * as THREE from 'three';
import { mulberry, GLSL_NOISE } from './plants/shared.js';
import { renderInto } from './plants/atlas.js';

const VS = 'in vec3 position; out vec2 u; void main(){u=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
class Quad {
  constructor(fs, uniforms) { this.u = uniforms; this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: 'precision highp float; precision highp sampler2D; in vec2 u; out vec4 o;\n' + fs, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending }); const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); m.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(m); this.cam = new THREE.Camera(); }
  draw(r, rt) { renderInto(r, rt, this.scene, this.cam); }
}
const half = (s, o = {}) => new THREE.WebGLRenderTarget(s, s, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, ...o });

// Two cascades of 44 waves on tiles of L metres. Wave vectors are whole multiples of 2pi/L so each tile repeats without a seam.
export const TILE = [34.0, 5.6], PER = 44;
export function createWaves(renderer) {
  const r = mulberry(2024), G = 9.81, ST = 7.3e-5, wind = 0.55, cas = TILE.map((L, c) => {
    const w = [], [lo, hi] = c ? [0.085, 1.4] : [1.1, 13], used = new Set(); let guard = 0;
    while (w.length < PER && guard++ < 5000) {
      const lam = lo * Math.pow(hi / lo, Math.pow((w.length + r()) / PER, 0.9)), k = 2 * Math.PI / lam, a = wind + (r() + r() + r() - 1.5) * (c ? 1.9 : 1.35), n = Math.round(Math.cos(a) * k * L / 6.2832), m = Math.round(Math.sin(a) * k * L / 6.2832); if ((!n && !m) || used.has(n + '_' + m)) continue; used.add(n + '_' + m);
      const kk = Math.hypot(n, m) * 6.2832 / L, depth = 2.2, om = Math.sqrt((G * kk + ST * kk ** 3) * Math.tanh(kk * depth)); // gravity-capillary dispersion at finite depth
      w.push({ n, m, k: kk, om, amp: (c ? 0.020 : 0.0150) * Math.pow(Math.min(1, (6.2832 / kk) / (c ? 0.45 : 4)), 0.25) / kk, ph: r() * 6.2832 });
    }
    return { L, w, sigma2: w.reduce((s, q) => s + (q.amp * q.k) ** 2 / 2, 0), v: Array.from({ length: PER }, () => new THREE.Vector4()) };
  });
  const rts = [half(256), half(512)]; for (const t of rts) { t.texture.generateMipmaps = true; t.texture.minFilter = THREE.LinearMipmapLinearFilter; t.texture.anisotropy = 8; }
  const q = new Quad(`uniform vec4 uW[${PER}]; uniform float uL; void main(){ vec2 s=vec2(0.); float h=0.,c=0.; for(int i=0;i<${PER};i++){ vec4 w=uW[i]; float p=6.2831853*dot(w.xy,u)+w.w,k=6.2831853*length(w.xy)/uL; float sn=sin(p),cs=cos(p); h+=w.z*cs; s-=w.z*(6.2831853/uL)*w.xy*sn; c+=w.z*k*cs; } o=vec4(s,h,c); }`, { uW: { value: cas[0].v }, uL: { value: 1 } });
  return { tex: rts.map(t => t.texture), sigma2: cas.map(c => c.sigma2), count: cas.reduce((s, c) => s + c.w.length, 0),
    update(t) { cas.forEach((c, i) => { c.w.forEach((w, j) => c.v[j].set(w.n, w.m, w.amp, (w.ph - w.om * t) % 6.283185307)); q.u.uW.value = c.v; q.u.uL.value = c.L; q.draw(renderer, rts[i]); }); } };
}

export function bakeFoam(renderer) {
  const rt = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
  new Quad(GLSL_NOISE + `float pn(vec2 p,float per){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 j=mod(i,per),k=mod(i+1.,per);return mix(mix(h21(j),h21(vec2(k.x,j.y)),f.x),mix(h21(vec2(j.x,k.y)),h21(k),f.x),f.y);}
    float cell(vec2 p,float per){vec2 i=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),q=g+h22(mod(i+g,per)+.7)-f;float d=dot(q,q);if(d<a){b=a;a=d;}else if(d<b)b=d;}return sqrt(b)-sqrt(a);}
    void main(){ vec2 w=vec2(pn(u*8.,8.),pn(u*8.+3.3,8.))-.5; vec2 p=u+w*.09; float a=1.-smoothstep(0.,.16,cell(p*7.,7.)), b=1.-smoothstep(0.,.20,cell(p*17.,17.)), c=1.-smoothstep(0.,.3,cell(u*46.,46.)); float n=pn(u*5.,5.)*.55+pn(u*12.,12.)*.3+pn(u*30.,30.)*.15;
      o=vec4(clamp(a*.55+b*.45+c*.28,0.,1.)*(.6+.5*pn(u*60.,60.)),n,b*.5+c*.5,1.); }`, {}).draw(renderer, rt);
  return rt.texture;
}

// Height, velocity, foam in a window of SIZE metres. Moving things press water up in front and leave a trough behind.
export const SIM = 512, SIZE = 64;
export function createRipples(ctx, uTerrain) {
  const clampEdge = { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }; let a = half(SIM, clampEdge), b = half(SIM, clampEdge); const org = new THREE.Vector2(1e6, 0), shift = new THREE.Vector2(), cell = SIZE / SIM;
  const dis = Array.from({ length: 8 }, () => new THREE.Vector4()), vel = Array.from({ length: 8 }, () => new THREE.Vector4());
  const drops = Array.from({ length: 8 }, () => new THREE.Vector4()), queue = [];
  const u = { uDrop: { value: drops }, t: { value: null }, uShift: { value: shift }, uOrg: { value: org }, uDis: { value: dis }, uVel: { value: vel }, uDt: { value: 1 / 60 }, uTime: { value: 0 }, ...uTerrain };
  const q = new Quad(`uniform sampler2D t,tH,tFlow; uniform vec2 uShift,uOrg; uniform vec4 uDis[8],uVel[8],uDrop[8]; uniform float uDt,uTime; ${GLSL_NOISE}
    void main(){ vec2 e=vec2(1./${SIM}.,0.),p=u+uShift; vec2 w=uOrg+(u-.5)*${SIZE}.; vec2 wu=(w+1024.)/2048.; float dep=-textureLod(tH,wu,0.).r; vec2 fl=(textureLod(tFlow,wu,0.).xy*2.-1.)*2.;
      vec4 c=textureLod(t,p,0.); float l=textureLod(t,p-e.xy,0.).r,r=textureLod(t,p+e.xy,0.).r,d=textureLod(t,p-e.yx,0.).r,g=textureLod(t,p+e.yx,0.).r;
      if(any(lessThan(p,vec2(0.)))||any(greaterThan(p,vec2(1.)))){ o=vec4(0.); return; }
      float cs=clamp(sqrt(9.81*max(dep,0.)),.5,2.6), lap=(l+r+d+g)*.25-c.r, k=cs*cs*uDt*uDt/(${cell.toFixed(6)}*${cell.toFixed(6)})*4.; float v=c.g+lap*k; float foam=textureLod(t,p-fl*uDt/${SIZE}.,0.).b;
      for(int i=0;i<8;i++){ vec4 D=uDis[i]; if(D.z<=0.) continue; vec2 q=w-D.xy; float rr=D.z*.62,d2=dot(q,q)/(rr*rr); if(d2>7.) continue; vec2 V=uVel[i].xy; float sp=length(V); float f=exp(-d2); v+=f*dot(q,V)/rr*.0078*uVel[i].z*min(1.,D.w*2.); v-=f*.0010*sp*sin(uTime*21.+q.x*7.)*h21(q+uTime); float ring=smoothstep(2.6,1.1,d2)*smoothstep(.2,.9,d2);
        foam+=uDt*uVel[i].w*smoothstep(.7,4.,sp)*(ring*2.6*(.35+vnoise(w*5.+uTime*3.))+f*1.6*smoothstep(.4,-1.,dot(q,V)/(rr*max(sp,.1)))); }
      for(int i=0;i<8;i++){ vec4 D=uDrop[i]; if(D.w==0.) continue; vec2 q=w-D.xy; float d2=dot(q,q)/(D.z*D.z); if(d2>6.) continue; v-=D.w*(1.-d2)*exp(-d2); foam+=smoothstep(.002,.013,abs(D.w))*exp(-d2*.8)*(.25+.6*vnoise(w*9.+uTime)); }
      v*=exp(-uDt*.55); float h=(c.r+v)*exp(-uDt*.22); h-=h*.02; float land=smoothstep(.0,.10,dep); h*=land; v*=land; foam+=uDt*6.*smoothstep(.05,.16,abs(lap)*8.); foam*=exp(-uDt*(.42+.5*(1.-land))); vec2 ed=smoothstep(vec2(.5),vec2(.46),abs(u-.5)); o=vec4(clamp(h,-.4,.4)*mix(.9,1.,ed.x*ed.y),clamp(v,-.3,.3),min(foam,1.4)*land,1.); }`, u);
  return { get tex() { return a.texture; }, org, dis, drop(x, z, r, amp) { if (queue.length < 24) queue.push([x, z, Math.max(0.2, r), amp]); },
    update(dt, eye, ds, H) {
      let n = 0; for (const d of ds) { if (n >= 8) break; const g = H(d.x, d.z); if (g > -0.02) continue; const sub = -(d.y ?? 0); if (sub < 0.02) continue; dis[n].set(d.x, d.z, Math.max(0.35, d.r), Math.min(1, sub + 0.25)); vel[n].set(d.vx || 0, d.vz || 0, d.kind === 'player' ? 0.2 : 0.4, d.kind === 'player' ? 0.22 : 0.8); n++; } for (let i = n; i < 8; i++) dis[i].z = 0;
      const nx = Math.round(eye.x / cell) * cell, nz = Math.round(eye.z / cell) * cell; shift.set((nx - org.x) / SIZE, (nz - org.y) / SIZE); org.set(nx, nz); const steps = dt > 0.02 ? 2 : 1; u.uDt.value = Math.min(dt, 0.033) / steps; u.uTime.value += dt;
      for (let i = 0; i < steps; i++) { u.t.value = a.texture; for (let k = 0; k < 8; k++) { const d = queue.shift(); d ? drops[k].set(...d) : drops[k].set(0, 0, 1, 0); } q.draw(ctx.renderer, b); [a, b] = [b, a]; shift.set(0, 0); } return n;
    } };
}
