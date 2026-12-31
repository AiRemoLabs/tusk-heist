// Tileable 128^3 noise made on the GPU: r Perlin-Worley, g low Worley fbm, b fine Worley fbm, a Perlin fbm.
import * as THREE from 'three';
import { Pass } from './pass.js';
export function createNoise(renderer, N = 128) {
  const t = new THREE.WebGL3DRenderTarget(N, N, N, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
  t.texture.wrapS = t.texture.wrapT = t.texture.wrapR = THREE.RepeatWrapping;
  const p = new Pass(`uniform float uZ;
    uvec3 h3(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
    vec3 hv(ivec3 c,int f,uint s){ c=((c%f)+f)%f; return vec3(h3(uvec3(c)+uvec3(s,s*7u,s*13u)))/4294967295.; }
    float worley(vec3 p,int f,uint s){ p*=float(f); ivec3 i=ivec3(floor(p)); vec3 q=fract(p); float d=1e9; for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec3 g=ivec3(x,y,z); vec3 r=vec3(g)+hv(i+g,f,s)-q; d=min(d,dot(r,r)); } return 1.-min(1.,sqrt(d)); }
    float grad(ivec3 c,vec3 r,int f){ return dot(hv(c,f,91u)*2.-1.,r); }
    float perlin(vec3 p,int f){ p*=float(f); ivec3 i=ivec3(floor(p)); vec3 q=fract(p),u=q*q*q*(q*(q*6.-15.)+10.); 
      #define G(a,b,c) grad(i+ivec3(a,b,c),q-vec3(a,b,c),f)
      return mix(mix(mix(G(0,0,0),G(1,0,0),u.x),mix(G(0,1,0),G(1,1,0),u.x),u.y),mix(mix(G(0,0,1),G(1,0,1),u.x),mix(G(0,1,1),G(1,1,1),u.x),u.y),u.z); }
    float pf(vec3 p,int f){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*perlin(p,f); f*=2; a*=.55; } return s; }
    float wf(vec3 p,int f,uint s){ return worley(p,f,s)*.625+worley(p,f*2,s)*.25+worley(p,f*4,s)*.125; }
    void main(){ vec3 p=vec3(vUv,uZ); float w=wf(p,4,1u); float pn=clamp(pf(p,4)*1.15+.5,0.,1.); float pw=mix(1.,pn,.5); pw=abs(pw*2.-1.); float r=clamp(w+pw*(1.-w),0.,1.);
      o=vec4(r,wf(p,6,5u),wf(p,10,9u),pn); }`, { uZ: 0 });
  for (let i = 0; i < N; i++) { p.u.uZ.value = (i + 0.5) / N; if (i === N - 1) t.texture.generateMipmaps = true; p.render(renderer, t, i); }
  p.mat.dispose(); renderer.setRenderTarget(null);
  return t.texture;
}
