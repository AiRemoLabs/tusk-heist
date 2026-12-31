// Terrain/cloud shadow field, mist placement, and the half-resolution air march (haze, valley fog, mist banks, light shafts).
import * as THREE from 'three';
import { Pass, rt } from './pass.js';
import { VIEW } from './view.js';
import { SKY_SAMPLE } from './atmosphere.js';
import { ROADS, RIVER, LAKE, samplePath, nearestOnPath } from '../core/layout.js';

const MISTN = 256, SHN = 512;

function bakeMist(terrain) {
  // r ghat banks, g river/valley mist, b smoothed ground height
  const ghat = samplePath(ROADS.find(r => r.id === 'ghat').points, 14), river = samplePath(RIVER.points, 16), N = MISTN;
  const a = new Float32Array(N * N * 4); let g = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N * 2048 - 1024, z = (j + 0.5) / N * 2048 - 1024, k = j * N + i;
    const h = terrain?.heightAt?.(x, z); g[k] = Number.isFinite(h) ? h : 0;
    const p = nearestOnPath(ghat, x, z), along = p.i * 14, d = p.d;
    a[k * 4] = Math.exp(-((d / 62) ** 2)) * (0.72 + 0.28 * Math.sin(along * 0.026 + 0.8));
    const r = nearestOnPath(river, x, z).d, l = Math.max(0, Math.hypot(x - LAKE.x, z - LAKE.z) - LAKE.r);
    a[k * 4 + 1] = Math.max(Math.exp(-((r / 85) ** 2)), Math.exp(-((l / 70) ** 2)));
  }
  for (let it = 0; it < 3; it++) { const q = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let s = 0, w = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const u = i + x, v = j + y; if (u >= 0 && v >= 0 && u < N && v < N) { s += g[v * N + u]; w++; } } q[j * N + i] = s / w; } g = q; }
  const h = new Uint16Array(N * N * 4); for (let k = 0; k < N * N; k++) { a[k * 4 + 2] = g[k]; for (let c = 0; c < 4; c++) h[k * 4 + c] = THREE.DataUtils.toHalfFloat(a[k * 4 + c]); }
  const t = new THREE.DataTexture(h, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

export const CLOUD_SHAPE = /* glsl */`
uniform vec2 uLayer; uniform float uCoverage; uniform vec2 uCloudOff;
float cloudBase(sampler3D n,vec3 p,float lod){ float h=(p.y-uLayer.x)/(uLayer.y-uLayer.x); if(h<=0.||h>=1.) return 0.;
  vec2 q=p.xz+uCloudOff; float w=textureLod(n,vec3(q.x,960.,q.y)/9000.,1.).a; float cov=clamp(uCoverage*(.55+.9*w),0.,.95);
  vec4 s=textureLod(n,vec3(q.x,p.y*1.5,q.y)/2600.,lod); float sh=s.r*(.62+.38*s.g);
  float top=mix(.5,1.,w); float g=smoothstep(0.,.12,h)*(1.-smoothstep(top*.45,top,h)); return max(0.,sh*mix(.75,1.,g)*g-(1.-cov))/max(.05,cov); }
`;

export function createAir(ctx, V, atmo, noise) {
  const { renderer, terrain } = ctx;
  const hasH = !!terrain?.heightTex;
  const shH = rt(SHN, SHN), field = rt(SHN, SHN), mist = bakeMist(terrain);
  const hP = new Pass(`uniform sampler2D uH; uniform vec3 uDir; uniform float uOn;
    float H(vec2 p){ return textureLod(uH,(p+1024.)/2048.,0.).r; }
    void main(){ if(uOn<.5){ o=vec4(-5000.,1.,0.,1.); return; } vec2 p=vUv*2048.-1024.; float hl=max(length(uDir.xz),1e-3),tn=uDir.y/hl; vec2 d=uDir.xz/hl; float h0=H(p),best=h0-2.,bs=1.; float mx=min(2600.,(460.-h0)/max(tn,.02));
      for(int i=0;i<150;i++){ float f=(float(i)+1.)/150.,s=5.+f*f*mx; vec2 q=p+d*s; if(max(abs(q.x),abs(q.y))>1024.) break; float v=H(q)-s*tn; if(v>best){ best=v; bs=s; } }
      o=vec4(best,.8+bs*.012,h0,1.); }`, { uH: terrain?.heightTex ?? null, uDir: atmo.env.uKeyDir, uOn: hasH ? 1 : 0 });

  const C = { uNoise: { value: noise }, uLayer: { value: new THREE.Vector2(560, 940) }, uCoverage: atmo.SU.uCoverage, uCloudOff: atmo.SU.uCloudOff };
  atmo.SU.uNoise.value = noise;
  const fP = new Pass(CLOUD_SHAPE + `uniform sampler2D uSh; uniform sampler3D uNoise; uniform vec3 uDir;
    void main(){ vec4 s=textureLod(uSh,vUv,0.); vec3 p=vec3(vUv.x*2048.-1024.,s.b,vUv.y*2048.-1024.); float y=max(uDir.y,.09); float c=0.;
      for(int i=0;i<3;i++){ float h=mix(uLayer.x,uLayer.y,.15+.2*float(i)); c+=cloudBase(uNoise,p+uDir*((h-p.y)/y),1.5); }
      o=vec4(s.r,s.g,exp(-c*3.2),s.b); }`, { ...C, uSh: shH.texture, uDir: atmo.env.uKeyDir });

  const v4 = () => Array.from({ length: 6 }, () => new THREE.Vector4());
  const U = {
    ...V, uField: { value: field.texture }, uMist: { value: mist }, uNoise: C.uNoise, uSky: { value: atmo.skyTex }, uKeyDir: atmo.env.uKeyDir, uKeyE: atmo.env.uKeyE,
    uHaze: { value: 4e-4 }, uHazeH: { value: 170 }, uValley: { value: 0 }, uMistK: { value: 1 }, uAmb: { value: 1 }, uWind: { value: new THREE.Vector3() }, uCloudSh: { value: .6 },
    uSh0: { value: null }, uSh1: { value: null }, uM0: { value: new THREE.Matrix4() }, uM1: { value: new THREE.Matrix4() }, uFarOn: { value: 1 }, uHg: { value: .74 }, uLN: { value: 0 }, uNightSc: { value: 0 }, uLP: { value: v4() }, uLD: { value: v4() }, uLC: { value: v4() },
  };
  const air = new Pass(VIEW + SKY_SAMPLE + `uniform sampler2D uField,uMist,uSky; uniform sampler3D uNoise; uniform sampler2DShadow uSh0,uSh1; uniform mat4 uM0,uM1; uniform vec3 uKeyDir,uKeyE,uWind;
    uniform float uHaze,uHazeH,uValley,uMistK,uAmb,uFarOn,uHg,uCloudSh; uniform int uDisN,uLN; uniform vec4 uLP[6],uLD[6],uLC[6]; uniform float uNightSc; uniform vec4 uDis[8],uDisV[8];
    float hg(float g,float c){ return (1.-g*g)/(12.566*pow(1.+g*g-2.*g*c,1.5)); }
    float vis(vec3 w){ vec4 f=textureLod(uField,(w.xz+1024.)/2048.,0.); float s=smoothstep(-f.g,f.g,w.y-f.r)*mix(1.,f.b,uCloudSh); if(s<.01) return s;
      vec3 c=(uM0*vec4(w,1.)).xyz; vec2 e=abs(c.xy-.5); if(max(e.x,e.y)<.49&&c.z<1.) return s*texture(uSh0,c-vec3(0.,0.,1e-4));
      if(uFarOn>.5){ c=(uM1*vec4(w,1.)).xyz; e=abs(c.xy-.5); if(max(e.x,e.y)<.49&&c.z<1.) return s*texture(uSh1,c-vec3(0.,0.,3e-4)); } return s; }
    float mistD(vec3 w,float dist){ vec4 m=textureLod(uMist,(w.xz+1024.)/2048.,0.); float h=max(0.,w.y-m.b); float a=m.r*exp(-h*h*.011)*1.15+m.g*exp(-h*h*.028)*.85; if(a<.02) return 0.;
      vec3 q=w; q.y*=2.; float n=textureLod(uNoise,(q+uWind*.8)/210.,0.).r*.62+textureLod(uNoise,(q+uWind*1.7)/64.,0.).g*.38; float d=smoothstep(1.1-a*.55,1.27-a*.42,n+a*.2)*a;
      if(dist<130.) for(int i=0;i<uDisN;i++){ vec3 r=w-uDis[i].xyz; vec2 v=uDisV[i].xz; float sp=length(v); vec2 dir=sp>.002?v/sp:vec2(0.); float al=dot(r.xz,dir); float back=clamp(-al,0.,min(uDisV[i].w*.9,16.)); vec2 e=r.xz+dir*back; float R=uDis[i].w*1.5+2.2-back*.1;
        d*=mix(1.,smoothstep(.35,1.35,length(vec3(e,r.y*.7))/max(R,1.)),1.-back/22.); }
      return d; }
    void main(){ ivec2 px=ivec2(gl_FragCoord.xy)*SCALE+int(mod(uFrame,2.)); px=min(px,ivec2(uRes)-1); float z=texelFetch(uDepth,px,0).r; vec3 ray=rayAt((vec2(px)+.5)/uRes); float rl=length(ray); vec3 d=ray/rl;
      bool sky=z>=.9999999; float D=sky?9000.:linZ(z)*rl; float mx=min(D,d.y>.02?min(9000.,700./d.y+500.):9000.);
      float cs=dot(d,uKeyDir); float ph=.62*hg(uHg,cs)+.38*hg(.12,cs); float phM=.45*hg(.68,cs)+.55*hg(.05,cs);
      vec3 zen=skyLut(uSky,vec3(0.,1.,0.)),avg=zen*.3; for(int i=0;i<4;i++){ float a=float(i)*1.5708+.4; avg+=skyLut(uSky,normalize(vec3(sin(a),.45,cos(a))))*.175; }
      vec3 hor=skyLut(uSky,normalize(vec3(d.x,max(abs(d.y)*.4,.045),d.z))); vec3 amb=mix(avg,hor,.5)*uAmb*vec3(.86,.99,1.2);
      vec3 ambM=mix(vec3(dot(avg,vec3(.3,.5,.2))),avg,.45)*uAmb*.95; vec3 L=vec3(0.); float T=1.,j=ignT(gl_FragCoord.xy),prev=0.; float nearE=min(mx,110.);
      for(int i=0;i<STEPS;i++){ float f=float(i+1)/float(STEPS),t1; 
        // first ~45% of the steps cover the near 110 m (shafts, mist), the rest stretch out
        if(f<=.45){ float g=f/.45; t1=nearE*g*mix(g,1.,.35); } else { if(mx<=110.) break; float g=(f-.45)/.55; t1=nearE+(mx-nearE)*g*g*g; }
        float dt=t1-prev,t=prev+dt*j; prev=t1; vec3 w=uCam+d*t; if(dt<=0.) continue;
        float base=uHaze*exp(-max(0.,w.y)/uHazeH)+uValley*exp(-max(0.,w.y-2.)/16.); float m=t<1400.?mistD(w,t)*uMistK*.042:0.; float s=base+m; if(s<1e-7) continue;
        float v=vis(w); float e=1.-exp(-s*dt); vec3 S=(uKeyE*v*(base*ph+m*phM)+amb*base+ambM*m)/s; 
        
        #ifdef LIGHTS
        if(t<nearE) for(int k=0;k<uLN;k++){ vec3 r=uLP[k].xyz-w; float l2=dot(r,r),l=sqrt(l2); if(l>uLP[k].w) continue; vec3 ld=r/l; float c=smoothstep(uLD[k].w,uLC[k].w,-dot(ld,uLD[k].xyz)); float q=l/uLP[k].w; q=1.-q*q*q*q; S+=uLC[k].rgb*c*q*q/(l2+.6)*(.7*hg(.55,-dot(ld,d)*-1.)+.3*.0796)*(1.+uNightSc/s); }
        #endif
        L+=T*e*S; T*=1.-e; if(T<.004) break; }
      o=vec4(min(L,vec3(60.)),T); }`, U, { defines: { STEPS: 36, SCALE: 2 } });
  const lights = [], wp = new THREE.Vector3(), tp = new THREE.Vector3(); let scan = 0;
  return {
    U, air, C, field, shH,
    // Beams and lamp glow: the nearest visible spot and point lights scatter in the near air.
    updateLights(camPos, night) {
      if (scan-- <= 0) { scan = 30; lights.length = 0; ctx.scene.traverse(o => { if (o.isSpotLight || o.isPointLight) lights.push(o); }); }
      const on = []; for (const l of lights) { if (!(l.intensity > 0)) continue; let p = l, vis = true; while (p) { if (!p.visible) { vis = false; break; } if (!p.parent && p !== ctx.scene) vis = false; p = p.parent; } if (!vis) continue; wp.setFromMatrixPosition(l.matrixWorld); const d = wp.distanceTo(camPos); if (d < 110 + (l.distance || 60)) on.push([d, l]); }
      on.sort((a, b) => a[0] - b[0]); const n = night > .05 ? Math.min(6, on.length) : 0; U.uLN.value = n; U.uNightSc.value = .0014 * night;
      for (let i = 0; i < n; i++) { const l = on[i][1]; wp.setFromMatrixPosition(l.matrixWorld); U.uLP.value[i].set(wp.x, wp.y, wp.z, l.distance || 60); U.uLC.value[i].set(l.color.r, l.color.g, l.color.b, 0).multiplyScalar(l.intensity * night * (l.isSpotLight ? .7 : .35));
        if (l.isSpotLight) { tp.setFromMatrixPosition(l.target.matrixWorld).sub(wp).normalize(); U.uLD.value[i].set(tp.x, tp.y, tp.z, Math.cos(l.angle)); U.uLC.value[i].w = Math.cos(l.angle * (1 - l.penumbra)) + 1e-4; } else { U.uLD.value[i].set(0, 1, 0, -3); U.uLC.value[i].w = -2; } }
      const D = n > 0; if (D !== !!air.mat.defines.LIGHTS) { if (D) air.mat.defines.LIGHTS = 1; else delete air.mat.defines.LIGHTS; air.mat.needsUpdate = true; }
    },
    updateSunField() { hP.render(renderer, shH); },
    updateField() { fP.render(renderer, field); },
  };
}
