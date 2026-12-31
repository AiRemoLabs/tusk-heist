// AO, composite, TAA, motion blur, bloom, exposure, final grade.
import * as THREE from 'three';
import { Pass, rt } from './pass.js';
import { VIEW, VELOCITY } from './view.js';

export function createPost(ctx, V) {
  const { renderer } = ctx;
  const ao = new Pass(VIEW + `
    vec3 P(ivec2 q){ q=clamp(q,ivec2(0),ivec2(uRes)-1); return rayAt((vec2(q)+.5)/uRes)*linZ(texelFetch(uDepth,q,0).r); }
    void main(){ ivec2 px=ivec2(gl_FragCoord.xy)*2; float z=texelFetch(uDepth,px,0).r; float lz=linZ(z); o=vec4(1.,lz,0.,1.); if(lz>220.) return;
      vec3 p=P(px),a=P(px+ivec2(1,0))-p,b=p-P(px-ivec2(1,0)),c=P(px+ivec2(0,1))-p,e=p-P(px-ivec2(0,1)); vec3 dx=dot(a,a)<dot(b,b)?a:b,dy=dot(c,c)<dot(e,e)?c:e; vec3 n=normalize(cross(dx,dy)); vec3 v=-normalize(p); if(dot(n,v)<0.) n=-n;
      float R=1.5+lz*.012, rp=min(R/lz*uRes.y/(2.*length(uU)),uRes.y*.12); if(rp<2.) return; float ph=ignT(gl_FragCoord.xy),occ=0.; float j=fract(ph*7.13+.37);
      for(int s=0;s<2;s++){ float an=(float(s)+ph)*1.5707963; vec2 dir=vec2(cos(an),sin(an)); 
        for(int k=0;k<2;k++){ float sg=k==0?1.:-1.,hz=.0; for(int i=0;i<4;i++){ float r=(float(i)+j)/4.; r=r*r*rp+1.5; vec3 q=P(px+ivec2(dir*sg*r))-p; float l=length(q); float c1=dot(q,n)/max(l,1e-4)-.06; hz=max(hz,c1*(1.-smoothstep(R*.4,R,l))); } occ+=hz; } }
      o=vec4(clamp(1.-occ*.25*1.15,0.,1.),lz,0.,1.); o.x=mix(o.x,1.,smoothstep(120.,220.,lz)); }`, V);
  const aoBlur = new Pass(`uniform sampler2D uT; void main(){ ivec2 c=ivec2(gl_FragCoord.xy),sz=textureSize(uT,0)-1; vec2 m=texelFetch(uT,c,0).xy; float s=0.,w=0.; for(int y=-2;y<=1;y++)for(int x=-2;x<=1;x++){ vec2 q=texelFetch(uT,clamp(c+ivec2(x,y),ivec2(0),sz),0).xy; float k=exp(-abs(q.y-m.y)/(.03*m.y+.02)); s+=q.x*k; w+=k; } o=vec4(s/max(w,1e-4),m.y,0.,1.); }`, { uT: null });

  const comp = new Pass(VIEW + `uniform sampler2D uScene,uAO,uAir,uCloud; uniform float uAoOn,uLayerY,uUnder; uniform vec3 uMurk;
    float h2(vec2 p){ vec3 k=fract(vec3(p.xyx)*.1031); k+=dot(k,k.yzx+33.33); return fract((k.x+k.y)*k.z); } float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
    void main(){ ivec2 px=ivec2(gl_FragCoord.xy); float z=texelFetch(uDepth,px,0).r; vec3 ray=rayAt(vUv); float rl=length(ray),lz=linZ(z); bool sky=z>=.9999999; vec3 c=max(vec3(0.),texelFetch(uScene,px,0).rgb); if(any(isnan(c))||any(isinf(c))) c=vec3(0.); c=min(c,vec3(200.));
      if(uAoOn>.5&&!sky){ vec2 sz=vec2(textureSize(uAO,0)),f=gl_FragCoord.xy*.5-.5; ivec2 b=ivec2(floor(f)); vec2 fr=f-vec2(b); float s=0.,w=0.; for(int i=0;i<4;i++){ ivec2 q=ivec2(i&1,i>>1); vec2 t=texelFetch(uAO,clamp(b+q,ivec2(0),ivec2(sz)-1),0).xy; float k=mix(1.-fr.x,fr.x,float(q.x))*mix(1.-fr.y,fr.y,float(q.y))*exp(-abs(t.y-lz)/(.04*lz+.02))+1e-4; s+=t.x*k; w+=k; } float a=s/w; a=mix(1.,a,.8); c*=mix(vec3(a),pow(vec3(a),vec3(.8,.9,1.)),.5); }
      float up=ray.y/rl; if(up>.018){ float t=(uLayerY-uCam.y)/up; float k=sky?1.:smoothstep(t,t+150.,lz*rl); if(k>0.){ vec4 cl=textureLod(uCloud,vUv,0.); c=c*mix(1.,cl.a,k)+cl.rgb*k; } }
      // depth-aware upsample of the air
      ivec2 as=textureSize(uAir,0); vec2 f=gl_FragCoord.xy/float(ASCALE)-.5; ivec2 b=ivec2(floor(f+.5)); vec4 s=vec4(0.); float w=0.; float ref=sky?9000.:lz; int od=int(mod(uFrame,2.));
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 q=clamp(b+ivec2(x,y),ivec2(0),as-1); float qz=texelFetch(uDepth,min(q*ASCALE+od,ivec2(uRes)-1),0).r; float ql=qz>=.9999999?9000.:linZ(qz); vec2 dd=vec2(q)-f; float k=exp(-dot(dd,dd)*.7)*(exp(-abs(ql-ref)/(.05*ref+.3))+1e-4); s+=texelFetch(uAir,q,0)*k; w+=k; }
      s/=w;
      if(uUnder>.0){ // seen from under water: everything fades into green, the surface shines overhead
        vec3 D=ray/rl; float L=sky?300.:lz*rl, top=D.y>1e-3?-uCam.y/D.y:1e5; vec3 cc=c; float light=.75+.45*D.y;
        if(top<L){ vec2 p=uCam.xz+D.xz*top; float w1=n2(p*1.7+uUnder*.7)+n2(p*3.9-uUnder*1.1)*.5; cc=mix(uMurk*1.1,(c*s.a+s.rgb)*.8,smoothstep(.56,.74,D.y+(w1-.75)*.16)); cc+=uMurk*smoothstep(.95,1.3,w1)*2.; L=top; }
        else { vec2 p=uCam.xz+D.xz*L+D.y*L*vec2(.3,.2); float k=n2(p*2.3+uUnder*.6)-n2(p*2.3-uUnder*.5+7.); cc*=vec3(.62,.86,.74)*(1.+1.1*pow(max(0.,1.-abs(k)*4.5),2.)*exp(-L*.12)); }
        vec3 T=exp(-L*vec3(.17,.075,.095)); o=vec4(cc*T+uMurk*light*(1.-T),1.); return; }
      o=vec4(c*s.a+s.rgb,1.); }`, { ...V, uScene: null, uAO: null, uAir: null, uCloud: null, uAoOn: 1, uLayerY: 560, uUnder: 0, uMurk: new THREE.Color() }, { defines: { ASCALE: 2 } });

  const taa = new Pass(VIEW + VELOCITY + `uniform sampler2D uIn,uHist; uniform float uReset;
    vec3 enc(vec3 c){ c=c/(1.+max(c.r,max(c.g,c.b))); return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25))); }
    vec3 dec(vec3 y){ vec3 c=vec3(y.x+y.y-y.z,y.x+y.z,y.x-y.y-y.z); c=max(c,vec3(0.)); return c/max(1e-3,1.-max(c.r,max(c.g,c.b))); }
    vec3 cat(vec2 uv){ vec2 p=uv*uRes,c=floor(p-.5)+.5,f=p-c; vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2; vec2 a=(c-1.)/uRes,b=(c+2.)/uRes,m=(c+w2/w12)/uRes;
      vec4 r=vec4(textureLod(uHist,vec2(m.x,a.y),0.).rgb,1.)*(w12.x*w0.y)+vec4(textureLod(uHist,vec2(a.x,m.y),0.).rgb,1.)*(w0.x*w12.y)+vec4(textureLod(uHist,m,0.).rgb,1.)*(w12.x*w12.y)+vec4(textureLod(uHist,vec2(b.x,m.y),0.).rgb,1.)*(w3.x*w12.y)+vec4(textureLod(uHist,vec2(m.x,b.y),0.).rgb,1.)*(w12.x*w3.y); return max(vec3(0.),r.rgb/r.a); }
    void main(){ ivec2 px=ivec2(gl_FragCoord.xy),sz=ivec2(uRes)-1; vec3 cur=enc(texelFetch(uIn,px,0).rgb),m=vec3(0.),m2=vec3(0.),rec=vec3(0.); float rw=0.,zb=2.; ivec2 bp=px;
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 q=clamp(px+ivec2(x,y),ivec2(0),sz); vec3 c=enc(texelFetch(uIn,q,0).rgb); m+=c; m2+=c*c; float z=texelFetch(uDepth,q,0).r; if(z<zb){ zb=z; bp=q; } vec2 d=vec2(x,y)-uJit*uRes*.5; float k=exp(-2.2*dot(d,d)); rec+=c*k; rw+=k; }
      rec/=rw; vec3 rel=rayAt((vec2(bp)+.5)/uRes)*linZ(zb); vec2 v=velocity(rel,zb>=.9999999); vec2 uv=vUv-v; 
      if(uReset>.5||any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))){ o=vec4(dec(rec),1.); return; }
      m/=9.; vec3 sd=sqrt(max(vec3(0.),m2/9.-m*m)); float sp=length(v*uRes); float g=mix(1.35,.95,clamp(sp/12.,0.,1.)); vec3 h=enc(cat(uv)),e=sd*g+1e-4,d=h-m; vec3 a=abs(d/e); float mxa=max(a.x,max(a.y,a.z)); if(mxa>1.) h=m+d/mxa;
      float k=mix(.07,.16,clamp(sp/20.,0.,1.)); o=vec4(dec(mix(h,rec,k)),1.); }`, { ...V, uIn: null, uHist: null, uReset: 1 });

  const mb = new Pass(VIEW + VELOCITY + `uniform sampler2D uIn; uniform float uShutter;
    void main(){ vec3 c=textureLod(uIn,vUv,0.).rgb; ivec2 px=ivec2(gl_FragCoord.xy); float z=texelFetch(uDepth,px,0).r; vec2 v=velocity(rayAt(vUv)*linZ(z),z>=.9999999)*uShutter; float l=length(v*uRes); if(l<1.){ o=vec4(c,1.); return; } v*=min(1.,uRes.y*.035/l);
      float j=ignT(gl_FragCoord.xy)-.5,lz=linZ(z); vec3 s=c; float w=1.; for(int i=0;i<8;i++){ vec2 q=vUv+v*((float(i)+.5+j)/8.-.5); if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.)))) continue; float qz=linZ(textureLod(uDepth,q,0.).r); float k=qz<lz*.8?.12:1.; s+=textureLod(uIn,q,0.).rgb*k; w+=k; } o=vec4(s/w,1.); }`, { ...V, uIn: null, uShutter: .5 });

  const down = new Pass(`uniform sampler2D uT; uniform float uFirst,uExp,uTh; uniform sampler2D uAE;
    vec3 S(vec2 o1){ vec3 c=textureLod(uT,vUv+o1/vec2(textureSize(uT,0)),0.).rgb; return c; }
    vec3 K(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); }
    void main(){ vec3 a=S(vec2(-2,2)),b=S(vec2(0,2)),c=S(vec2(2,2)),d=S(vec2(-2,0)),e=S(vec2(0)),f=S(vec2(2,0)),g=S(vec2(-2,-2)),h=S(vec2(0,-2)),i=S(vec2(2,-2)),j=S(vec2(-1,1)),k=S(vec2(1,1)),l=S(vec2(-1,-1)),m=S(vec2(1,-1)); vec3 r;
      if(uFirst>.5){ r=K((a+b+d+e)*.25)*.125+K((b+c+e+f)*.25)*.125+K((d+e+g+h)*.25)*.125+K((e+f+h+i)*.25)*.125+K((j+k+l+m)*.25)*.5; r/=max(1e-3,1.-max(r.r,max(r.g,r.b))); r*=uExp*textureLod(uAE,vec2(.5),0.).r; float L=max(r.r,max(r.g,r.b)); float s=clamp(L-uTh+.4,0.,.8); s=s*s/1.6; r*=max(L-uTh,s)/max(L,1e-3); r=min(r,vec3(24.)); }
      else r=e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125; o=vec4(r,1.); }`, { uT: null, uFirst: 0, uExp: 1, uTh: 1.35, uAE: null });
  const up = new Pass(`uniform sampler2D uT; uniform float uW; void main(){ vec2 p=1./vec2(textureSize(uT,0)); vec3 c=textureLod(uT,vUv,0.).rgb*4.; for(int i=0;i<4;i++){ vec2 d=vec2(i&1,i>>1)*2.-1.; c+=textureLod(uT,vUv+d*p,0.).rgb; c+=2.*textureLod(uT,vUv+(i<2?vec2(d.x,0.):vec2(0.,d.x))*p,0.).rgb; } o=vec4(c/16.*uW,1.); }`, { uT: null, uW: 1 }).blend(THREE.CustomBlending);
  up.mat.blendSrc = up.mat.blendDst = THREE.OneFactor; up.mat.blendEquation = THREE.AddEquation;

  // Gentle auto exposure around the preset exposure.
  const ae = new Pass(`uniform sampler2D uT,uOld; uniform float uExp,uK,uKey,uAmt; void main(){ float s=0.,w=0.; for(int y=0;y<8;y++)for(int x=0;x<12;x++){ vec2 u=(vec2(x,y)+.5)/vec2(12.,8.); vec3 c=textureLod(uT,u,0.).rgb; float k=mix(1.,.45,smoothstep(.45,.9,u.y)); s+=k*log2(max(1e-3,dot(c,vec3(.25,.6,.15))*uExp)); w+=k; } float l=exp2(s/w); float t=clamp(pow(uKey/l,uAmt),.72,1.55); float p=texelFetch(uOld,ivec2(0),0).r; o=vec4(p>0.?mix(p,t,uK):t,0.,0.,1.); }`, { uT: null, uOld: null, uExp: 1, uK: 1, uKey: .17, uAmt: .35 });

  const fin = new Pass(`uniform sampler2D uT,uBloom,uAE; uniform float uExp,uBloomK,uSharp,uSeed,uSat,uContrast,uVig; uniform vec3 uShadow,uHigh; uniform vec2 uRes;
    vec3 agx(vec3 c){ const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
      c=A*c; c=clamp(log2(max(c,vec3(1e-10))),-12.47393,4.026069); c=(c+12.47393)/16.5; vec3 x=c,x2=x*x,x4=x2*x2; return 15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232; }
    vec3 agxOut(vec3 c){ const mat3 A=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116); return A*c; }
    float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    vec3 T(vec2 u){ return textureLod(uT,u,0.).rgb; }
    void main(){ vec2 px=1./uRes,c0=vUv-.5; float r2=dot(c0,c0); vec2 ca=c0*r2*.0042; vec3 c=vec3(T(vUv+ca).r,T(vUv).g,T(vUv-ca).b);
      // contrast-adaptive sharpen
      vec3 a=T(vUv+vec2(px.x,0.)),b=T(vUv-vec2(px.x,0.)),d=T(vUv+vec2(0.,px.y)),e=T(vUv-vec2(0.,px.y)); float lc=dot(c,vec3(.3,.6,.1)),la=dot(a,vec3(.3,.6,.1)),lb=dot(b,vec3(.3,.6,.1)),ld=dot(d,vec3(.3,.6,.1)),le=dot(e,vec3(.3,.6,.1));
      float mn=min(lc,min(min(la,lb),min(ld,le))),mxx=max(lc,max(max(la,lb),max(ld,le))); float am=uSharp*sqrt(clamp(mn/max(mxx,1e-4),0.,1.)); float ls=clamp(lc+(4.*lc-la-lb-ld-le)*am,mn*.92,mxx*1.08); c*=ls/max(lc,1e-4);
      float ex=uExp*textureLod(uAE,vec2(.5),0.).r; c*=ex; c+=textureLod(uBloom,vUv,0.).rgb*uBloomK; c*=1.-uVig*smoothstep(.12,.75,r2*1.5);
      c=agx(c); c=max(c,vec3(0.)); 
      float l=dot(c,vec3(.2126,.7152,.0722)); c=max(vec3(0.),(c-.18)*uContrast+.18*(1.+.0*l)); c=mix(vec3(l),c,1.); l=dot(c,vec3(.2126,.7152,.0722)); c=l+(c-l)*uSat; c=agxOut(c);
      l=clamp(dot(c,vec3(.2126,.7152,.0722)),0.,1.); c+=uShadow*(1.-smoothstep(0.,.5,l))*smoothstep(0.,.08,l+.03)+uHigh*smoothstep(.35,.95,l);
      float g=h(gl_FragCoord.xy+uSeed*61.7)+h(gl_FragCoord.xy+uSeed*17.3+91.)-1.; c+=g*.02*(1.-.6*l); o=vec4(clamp(c,0.,1.),1.); }`,
    { uT: null, uBloom: null, uAE: null, uExp: 1, uBloomK: .06, uSharp: .28, uSeed: 0, uSat: 1.2, uContrast: 1.1, uVig: .3, uShadow: new THREE.Vector3(-.012, .0, .02), uHigh: new THREE.Vector3(.02, .006, -.022), uRes: V.uRes });

  const LV = 6; let aoA = rt(4, 4), aoB = rt(4, 4), hdr = rt(4, 4), h0 = rt(4, 4), h1 = rt(4, 4), mbT = rt(4, 4), bl = Array.from({ length: LV }, () => rt(4, 4)), e0 = rt(1, 1), e1 = rt(1, 1);
  let reset = true, aeReset = true;
  return {
    comp, fin, down, ae, mb, up,
    setSize(w, h) { for (const t of [aoA, aoB]) t.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); for (const t of [hdr, h0, h1, mbT]) t.setSize(w, h); bl.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); reset = true; },
    reset(ex = false) { reset = true; if (ex) aeReset = true; },
    renderAO() { ao.render(renderer, aoA); aoBlur.u.uT.value = aoA.texture; aoBlur.render(renderer, aoB); },
    under(t, r, g, b) { comp.u.uUnder.value = t; comp.u.uMurk.value.setRGB(r, g, b); },
    composite(scene, air, cloud, aoOn) { const u = comp.u; u.uScene.value = scene; u.uAir.value = air; u.uCloud.value = cloud; u.uAO.value = aoB.texture; u.uAoOn.value = aoOn ? 1 : 0; comp.render(renderer, hdr); },
    renderTAA() { taa.u.uIn.value = hdr.texture; taa.u.uHist.value = h0.texture; taa.u.uReset.value = reset ? 1 : 0; taa.render(renderer, h1); [h0, h1] = [h1, h0]; },
    finish(exposure, dt, blur) {
      let src = h0.texture; if (blur && !reset) { mb.u.uIn.value = src; mb.render(renderer, mbT); src = mbT.texture; }
      down.u.uAE.value = e0.texture; down.u.uExp.value = exposure;
      for (let i = 0; i < LV; i++) { down.u.uFirst.value = i ? 0 : 1; down.u.uT.value = i ? bl[i - 1].texture : src; down.render(renderer, bl[i]); }
      for (let i = LV - 1; i > 0; i--) { up.u.uT.value = bl[i].texture; up.u.uW.value = .85; up.render(renderer, bl[i - 1]); }
      ae.u.uT.value = src; ae.u.uOld.value = e0.texture; ae.u.uExp.value = exposure; ae.u.uK.value = aeReset ? 1 : 1 - Math.exp(-dt * 1.2); ae.render(renderer, e1); [e0, e1] = [e1, e0]; aeReset = false;
      const u = fin.u; u.uT.value = src; u.uBloom.value = bl[0].texture; u.uAE.value = e0.texture; u.uExp.value = exposure; u.uSeed.value = (u.uSeed.value + .618) % 7; fin.render(renderer, null); reset = false;
    },
  };
}
