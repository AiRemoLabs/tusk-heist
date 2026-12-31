// Ray-marched broken cloud layer. A quarter of the history texels is marched each frame, the rest is reprojected.
import * as THREE from 'three';
import { Pass, rt } from './pass.js';
import { VIEW } from './view.js';
import { SKY_SAMPLE } from './atmosphere.js';
import { CLOUD_SHAPE } from './air.js';
export function createClouds(ctx, V, atmo, C) {
  const U = { ...V, ...C, uSky: { value: atmo.skyTex }, uKeyDir: atmo.env.uKeyDir, uKeyE: { value: new THREE.Vector3() }, uDens: { value: .02 }, uOff: { value: new THREE.Vector2() }, uTime: { value: 0 } };
  const march = new Pass(VIEW + SKY_SAMPLE + CLOUD_SHAPE + `uniform sampler2D uSky; uniform sampler3D uNoise; uniform vec3 uKeyDir,uKeyE; uniform float uDens; uniform ivec2 uOff;
    float hg(float g,float c){ return (1.-g*g)/(12.566*pow(1.+g*g-2.*g*c,1.5)); }
    float dens(vec3 p,float lod){ float b=cloudBase(uNoise,p,lod); if(b<=0.) return 0.; vec3 q=vec3(p.x+uCloudOff.x*1.25,p.y,p.z+uCloudOff.y*1.25); vec4 n=textureLod(uNoise,q/760.,lod); float e=n.g*.5+textureLod(uNoise,q/240.+n.a*.12,lod).b*.3+textureLod(uNoise,q/92.,lod).b*.2; b=clamp(b*2.1,0.,1.); return clamp((b-(1.-e)*.78*(1.-b*.55))*1.7,0.,1.); }
    void main(){ ivec2 px=(ivec2(gl_FragCoord.xy)*2+uOff)*SCALE; float z=0.; for(int i=0;i<9;i++) z=max(z,texelFetch(uDepth,clamp(px+(ivec2(i%3,i/3)-1)*3*SCALE,ivec2(0),ivec2(uRes)-1),0).r);   // wide test: march a few pixels behind silhouettes too, so edges never mix in empty texels
      vec3 ray=rayAt((vec2(px)+.5*float(SCALE))/uRes); float rl=length(ray); vec3 d=ray/rl; float D=z>=.9999999?1e9:linZ(z)*rl; o=vec4(0.,0.,0.,1.);
      if(d.y<.018) return; float t0=max(0.,(uLayer.x-uCam.y)/d.y),t1=(uLayer.y-uCam.y)/d.y; t1=min(t1,t0+2600.); if(t0>D||t1<=t0||t0>19000.) return;
      float cs=dot(d,uKeyDir),ph=(.5*hg(.82,cs)+.22*hg(.45,cs)+.28*hg(-.18,cs)); float dt=(t1-t0)/float(STEPS),j=ignT(gl_FragCoord.xy); float lod=clamp(log2(t0/5200.),0.,3.);
      vec3 zen=skyLut(uSky,vec3(0.,1.,0.)),hor=vec3(0.); for(int i=0;i<4;i++){ float a=float(i)*1.5708; hor+=skyLut(uSky,normalize(vec3(sin(a),.3,cos(a))))*.25; }
      vec3 L=vec3(0.); float T=1.,od=-1.; int n=0;
      for(int i=0;i<STEPS;i++){ vec3 p=uCam+d*(t0+dt*(float(i)+j)); float s=dens(p,lod); if(s<=.001) continue;
        if(od<0.||n++%2==0){ od=0.; float ls=30.; vec3 q=p; for(int k=0;k<4;k++){ q+=uKeyDir*ls; od+=(k<1?dens(q,lod+.5):min(1.,cloudBase(uNoise,q,lod+1.)*1.6))*ls; ls*=2.; } od*=uDens; }   // sun depth is refreshed every other dense sample
        float h=(p.y-uLayer.x)/(uLayer.y-uLayer.x); float pw=1.-exp(-s*7.); 
        float ms=exp(-od)*ph+exp(-od*.32)*.055+exp(-od*.1)*.02; vec3 S=uKeyE*ms*mix(.45,1.,pw)*1.55+mix(hor*.55,zen*.6+hor*.4,h)*mix(.5,1.,h)*.82;
        float e=exp(-s*uDens*1.6*dt); L+=T*(1.-e)*S; T*=e; if(T<.01){ T=0.; break; } }
      // aerial perspective towards the sky behind
      float a=1.-T,f=exp(-t0/7500.); vec3 bg=skyLut(uSky,normalize(vec3(d.x,max(d.y,.03),d.z))); L=mix(bg*a,L,f); float ed=smoothstep(.018,.06,d.y); o=vec4(L*ed,mix(1.,T,ed)); }`, U, { defines: { STEPS: 34, SCALE: 2 } });
  const temporal = new Pass(VIEW + `uniform sampler2D uNew,uHist; uniform mat4 uPrev; uniform float uBlend,uLayerY; uniform ivec2 uOff;
    void main(){ ivec2 fc=ivec2(gl_FragCoord.xy),c=fc>>1; bool hit=(fc&1)==uOff; vec4 n=texelFetch(uNew,c,0),mn=n,mx=n; ivec2 sz=textureSize(uNew,0)-1; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ if(x==0&&y==0) continue; vec4 s=texelFetch(uNew,clamp(c+ivec2(x,y),ivec2(0),sz),0); mn=min(mn,s); mx=max(mx,s); }
      vec3 d=normalize(rayAt(vUv)); float t=d.y>.018?max(50.,(uLayerY-uCam.y)/d.y):9000.; vec4 p=uPrev*vec4(d*t,1.); vec2 uv=p.xy/p.w*.5+.5; if(p.w<=0.||any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))) { o=textureLod(uNew,vUv,0.); return; }
      if(uBlend>=1.){ o=textureLod(uNew,vUv-(vec2(uOff)-.5)*.5/vec2(textureSize(uNew,0)),0.); return; }
      vec4 h=textureLod(uHist,uv,0.); vec4 ex=(mx-mn)*.2+.004; h=clamp(h,mn-ex,mx+ex); o=mix(h,n,hit?uBlend:.015); }`, { ...V, uOff: U.uOff, uNew: null, uHist: null, uBlend: .1, uLayerY: 680 });
  let a = rt(4, 4), b = rt(4, 4), raw = rt(4, 4), reset = true;
  return {
    U, march, get texture() { return a.texture; },
    setSize(w, h) { for (const t of [a, b]) t.setSize(w, h); raw.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); reset = true; }, reset() { reset = true; },
    render(renderer) { const k = V.uFrame.value & 3; U.uOff.value.set(k === 1 || k === 2 ? 1 : 0, k === 1 || k === 3 ? 1 : 0); march.render(renderer, raw); temporal.u.uNew.value = raw.texture; temporal.u.uHist.value = a.texture; temporal.u.uBlend.value = reset ? 1 : .32; temporal.render(renderer, b); [a, b] = [b, a]; reset = false; },
  };
}
