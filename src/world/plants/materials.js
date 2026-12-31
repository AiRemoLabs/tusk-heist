// Leaf, bark and impostor materials: MeshStandardMaterial with replaced vertex placement and surface code,
// so scene lights, shadows and the environment map apply unchanged.
import * as THREE from 'three';
import { U, GLSL_WIND, IGN, GLSL_NOISE } from './shared.js';

const HEAD_V = /* glsl */`
${GLSL_WIND}
attribute vec4 iA; attribute vec4 iB; uniform float uMirror; uniform vec4 uLod;
varying vec3 vW; varying vec3 vGN; varying vec4 vAux; varying vec2 vFade;
vec3 rotY(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z);}
vec3 plantWind(vec3 wp,vec3 root,float h,float H,float sway,float flut,float ph){
  float g=gust(root.xz)*uWind; vec2 d=uWindDir; float k=h/max(H,.5);
  float b=g*k*k*H*.018*(1.+.35*sin(uTime*(3.2/sqrt(H*.12+1.))+root.x+root.z));
  float br=sway*g*(.05+.004*H)*sin(uTime*1.7+ph*6.28+dot(wp.xz,vec2(.35,.3)));
  vec3 o=vec3(d.x*(b+br),br*.55-b*k*.12,d.y*(b+br));
  float f=flut*(.012+.035*g)*(.6+.4*min(H*.1,1.)); float t=uTime*(6.+3.*ph)+ph*40.;
  o+=f*vec3(sin(t+wp.x*3.),sin(t*1.23+wp.z*3.7),cos(t*.91+wp.y*4.)); return o; }
`;
const HEAD_F = /* glsl */`
${IGN}
uniform vec3 uEye; uniform float uFrame,uNight; uniform sampler2D uCover; uniform float uH;
varying vec3 vW; varying vec3 vGN; varying vec4 vAux; varying vec2 vFade;
vec3 gN=vec3(0.,1.,0.); float gAO=1., gTr=0., gRough=.8, gSpec=1.; vec3 gTc=vec3(0.);
vec3 instTint(vec3 c,float hue,float r){ float l=dot(c,vec3(.3,.6,.1)); c=mix(c,vec3(l),.10+.12*r); c*=mix(vec3(1.22,1.02,.70),vec3(.74,.93,.95),hue); return c*(.74+.52*r); }
float lodDither(vec2 f,float d){ return (d<f.x&&d>=f.y)?1.:0.; }
float coverAt(vec3 w){ return texture2D(uCover,(w.xz+1024.)/2048.).r; }
// share of the sky an under-canopy point still sees
float canopyAO(vec3 w,float h){ float c=coverAt(w); return mix(1.,mix(mix(.60,1.15,uNight),mix(1.,1.3,uNight),smoothstep(3.,24.,h)),c); }
`;
// Foliage light: wrapped diffuse, shadowed transmission that peaks when looking towards the sun.
const LIGHT = /* glsl */`
#include <lights_physical_pars_fragment>
void RE_Direct_Leaf(const in IncidentLight directLight,const in vec3 gp,const in vec3 n,const in vec3 v,const in vec3 cn,const in PhysicalMaterial material,inout ReflectedLight r){
  RE_Direct_Physical(directLight,gp,n,v,cn,material,r);
  float ndl=dot(n,directLight.direction), back=saturate(.38-.62*ndl), fwd=saturate(-dot(v,directLight.direction));
  float t=back*(.42+1.25*pow(fwd,3.))+saturate(.30-abs(ndl))*.35;
  r.directDiffuse+=directLight.color*gTc*(t*gTr*RECIPROCAL_PI);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Leaf
`;
export function inject(mat, uniforms, { vh, vm, fh = '', fm, light = true, key }) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD_V + vh).replace('#include <uv_vertex>', '#include <uv_vertex>\nvec3 P=vec3(0.),N=vec3(0.,1.,0.);\n' + vm)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=N;').replace('#include <begin_vertex>', 'vec3 transformed=P;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD_F + fh).replace('#include <map_fragment>', fm);
    if (!mat.isMeshDepthMaterial) {
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize((viewMatrix*vec4(gN,0.)).xyz); vec3 nonPerturbedNormal=normal;').replace('#include <normal_fragment_maps>', '')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=gAO; reflectedLight.indirectSpecular*=gAO*gAO; reflectedLight.directSpecular*=gAO*gSpec;');
      if (light) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', LIGHT);
    }
  };
  mat.customProgramCacheKey = () => 'plant-' + key; return mat;
}

const MODEL_V = /* glsl */`
attribute vec3 aU; attribute vec4 aD; varying vec3 vU; varying vec4 vD; uniform float uH;`;
const MODEL_M = /* glsl */`
{ float s=iA.w; vec3 L=rotY(position*s,iB.x); N=rotY(normal,iB.x); P=iA.xyz+L; float h=max(0.,position.y*s);
  WINDLINE
  vU=aU; vD=aD; vW=P-uEye; vGN=N; vAux=vec4(aU.z,iB.y,iB.z,h);
  float d=distance(iA.xz,uEye.xz); vFade=vec2(max(smoothstep(uLod.x,uLod.y,d),uMirror),smoothstep(uLod.z,uLod.w,d)); }`;
const mainV = wind => MODEL_M.replace('WINDLINE', wind);
const LEAF_WIND = 'P+=plantWind(P,iA.xyz,h,uH*s,aD.w,aD.x,aD.y);', BARK_WIND = 'P+=plantWind(P,iA.xyz,h,uH*s,aD.z,0.,0.);';

export function createMaterials(atlas, bark) {
  const lod = v => ({ value: v });
  const leaf = (lods, H, { rough = 0.55, trans = 1 } = {}) => {
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, metalness: 0 });
    return inject(m, { uMap: { value: atlas.map }, uNMap: { value: atlas.nmap }, uLod: lod(lods), uH: { value: H }, uP: { value: new THREE.Vector2(rough, trans) } }, { key: 'leaf', vh: MODEL_V, vm: mainV(LEAF_WIND), fh: `uniform sampler2D uMap,uNMap; uniform vec2 uP; varying vec3 vU; varying vec4 vD;`,
      fm: /* glsl */`{
        float dt=ign(gl_FragCoord.xy+5.588238*uFrame); if(lodDither(vFade,ign(gl_FragCoord.yx+19.7+3.31*uFrame))<.5) discard;
        vec3 q1=dFdx(vW),q2=dFdy(vW); vec2 t1=dFdx(vU.xy),t2=dFdy(vU.xy); vec3 V=normalize(-vW);
        vec3 fn=cross(q1,q2); fn=normalize(fn+vec3(1e-9)); float e=abs(dot(fn,V)); float mip=max(0.,.5*log2(max(dot(t1,t1),dot(t2,t2))*4194304.));
        vec4 a=texture2D(uMap,vU.xy); float al=a.a*(1.+mip*.13)*smoothstep(.06,.36,e)*smoothstep(1.1,3.5,length(vW)); if(al<.36+.34*dt) discard;
        vec4 nt=texture2D(uNMap,vU.xy); vec3 c=a.rgb/a.a; vec2 tn=nt.rg/max(nt.a,.02)*2.-1.; float tr=nt.b/max(nt.a,.02);
        float dt2=t1.x*t2.y-t1.y*t2.x; vec3 T=(q1*t2.y-q2*t1.y)*sign(dt2),B=(q2*t1.x-q1*t2.x)*sign(dt2); T/=length(T)+1e-9; B/=length(B)+1e-9;
        if(dot(fn,V)<0.) fn=-fn; float dist=length(vW), nk=mix(1.35,.6,smoothstep(10.,110.,dist));
        gN=normalize(normalize(vGN)+(T*tn.x+B*tn.y)*nk+fn*.22);
        c=instTint(c,vAux.y,vAux.z)*(.80+.42*vD.z); if(vD.z>.945) c=mix(c,vec3(.24,.17,.08)*(.6+c.g*4.),.85);
        gAO=vAux.x*canopyAO(vW+uEye,vAux.w)*mix(.45,1.,smoothstep(0.,.35,vAux.w)); c*=mix(.55,1.,vAux.x);
        gTr=tr*uP.y*mix(.35,1.,vAux.x); gSpec=.45; gTc=c*vec3(1.55,1.75,.55)+c.g*vec3(.10,.10,0.); gRough=mix(uP.x,.85,smoothstep(10.,90.,dist)); diffuseColor=vec4(c,1.); }` });
  };
  const barkM = (lods, H) => {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    return inject(m, { uBark: { value: bark.map }, uBarkN: { value: bark.nmap }, uLod: lod(lods), uH: { value: H } }, { key: 'bark', light: false, vh: MODEL_V, vm: mainV(BARK_WIND), fh: GLSL_NOISE + `uniform sampler2DArray uBark,uBarkN; varying vec3 vU; varying vec4 vD;`,
      fm: /* glsl */`{
        if(lodDither(vFade,ign(gl_FragCoord.yx+19.7+3.31*uFrame))<.5) discard;
        float ly=floor(vD.x*8.+.5); vec3 q1=dFdx(vW),q2=dFdy(vW); vec2 t1=dFdx(vU.xy),t2=dFdy(vU.xy); vec3 uv=vec3(vU.xy,ly);
        vec3 c=texture(uBark,uv).rgb; vec4 n=texture(uBarkN,uv); vec3 w=vW+uEye; vec3 N0=normalize(vGN);
        float ms=smoothstep(.42,.62,vnoise(w.xz*1.3+w.y*.55+vAux.z*31.)*.6+vnoise(w.zy*5.+w.x*4.)*.3+.22*N0.y+vD.w*.42-.10*smoothstep(3.,12.,vAux.w)-.06)*vD.w;
        vec3 mc=texture(uBark,vec3(vU.xy*1.7,4.)).rgb*vec3(.8,1.05,.7); c=mix(c,mc,clamp(ms,0.,.9)); c*=mix(vec3(1.14,1.02,.9),vec3(.88,.96,1.),vAux.y)*(.75+.5*vAux.z);
        float dt2=t1.x*t2.y-t1.y*t2.x; vec3 T=(q1*t2.y-q2*t1.y)*sign(dt2),B=(q2*t1.x-q1*t2.x)*sign(dt2); T/=length(T)+1e-9; B/=length(B)+1e-9; vec2 tn=n.rg*2.-1.;
        gN=normalize(N0+(T*tn.x+B*tn.y)*1.15); float ao=vAux.x*mix(.5,1.,n.a)*mix(.35,1.,smoothstep(-.1,1.1,vAux.w)); gAO=ao*canopyAO(w,vAux.w*.6); gRough=n.b; c*=mix(.6,1.,ao);
        diffuseColor=vec4(c,1.); }` });
  };
  const leafDepth = inject(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), { uMap: { value: atlas.map }, uLod: lod(new THREE.Vector4(-2, -1, 1e5, 2e5)), uH: { value: 20 } }, { key: 'leafD', vh: MODEL_V, vm: mainV('P+=plantWind(P,iA.xyz,h,uH*s,aD.w,0.,aD.y);'), fh: 'uniform sampler2D uMap; varying vec3 vU; varying vec4 vD;', fm: 'if(texture2D(uMap,vU.xy).a<.42) discard;' });
  const barkDepth = inject(new THREE.MeshDepthMaterial({}), { uLod: lod(new THREE.Vector4(-2, -1, 1e5, 2e5)), uH: { value: 20 } }, { key: 'barkD', vh: MODEL_V, vm: mainV(BARK_WIND), fm: '' });
  return { leaf, bark: barkM, leafDepth, barkDepth };
}

// ---- impostors: 8 azimuths x 2 elevations per tree kind ----
export const IMP = { az: 8, el: [0.14, 0.72], rows: 16 };
export function bakeImpostors(renderer, kinds, atlas, bark, cell = 256) {
  const W = cell * 16, opt = { count: 2, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const tmp = new THREE.WebGLRenderTarget(cell * 2, cell * 2, opt); tmp.textures[0].colorSpace = THREE.SRGBColorSpace;
  const out = new THREE.WebGLRenderTarget(W, W, { count: 2, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 2 }); out.textures[0].colorSpace = THREE.SRGBColorSpace;
  const vs = /* glsl */`in vec3 position,aU; in vec4 normal,aD; uniform mat4 projectionMatrix,viewMatrix; out vec3 vU; out vec4 vD; out vec3 vN,vP; void main(){ vU=aU; vD=aD; vN=normal.xyz; vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
  const mk = f => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { uMap: { value: atlas.map }, uNMap: { value: atlas.nmap }, uBark: { value: bark.map } }, vertexShader: vs, fragmentShader: `precision highp float; precision highp sampler2DArray; in vec3 vU; in vec4 vD; in vec3 vN,vP; uniform mat4 viewMatrix; uniform sampler2D uMap,uNMap; uniform sampler2DArray uBark; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
    void put(vec3 c,vec3 n,float ao){ vec3 v=normalize((viewMatrix*vec4(n,0.)).xyz); if(v.z<.0){v.z=0.;v=normalize(v);} o0=vec4(c,1.); o1=vec4(v.xy*.5+.5,ao,1.); } void main(){ ${f} }` });
  const ml = mk(`vec4 a=texture(uMap,vU.xy); if(a.a<.42) discard; vec4 nt=texture(uNMap,vU.xy); vec3 c=a.rgb/a.a*(.80+.42*vD.z); if(vD.z>.945) c=mix(c,vec3(.24,.17,.08)*(.6+c.g*4.),.85); vec2 tn=nt.rg/nt.a*2.-1.; put(c*mix(.55,1.,vU.z),normalize(vN)+vec3(tn.x,0.,tn.y)*.6,vU.z);`);
  const mb = mk(`float ly=floor(vD.x*8.+.5); vec3 c=texture(uBark,vec3(vU.xy,ly)).rgb; put(c*.66,normalize(vN),vD.y*.5);`);
  const sc = new THREE.Scene(), a = new THREE.Mesh(undefined, mb), b = new THREE.Mesh(undefined, ml); a.frustumCulled = b.frustumCulled = false; sc.add(a, b);
  const blit = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, uniforms: { t0: { value: tmp.textures[0] }, t1: { value: tmp.textures[1] } }, vertexShader: 'in vec3 position; out vec2 u; void main(){u=position.xy*.5+.5;gl_Position=vec4(position,1.);}', fragmentShader: 'precision highp float; in vec2 u; uniform sampler2D t0,t1; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; void main(){ o0=texture(t0,u); o1=texture(t1,u); }' });
  const sb = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blit); q.frustumCulled = false; sb.add(q);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -80, 80), c0 = new THREE.Camera();
  const old = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear, sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setClearColor(0, 0); renderer.autoClear = false;
  const mips = out.textures.map(t => t); for (const t of mips) t.generateMipmaps = false; renderer.setRenderTarget(out); renderer.clear();
  const info = [];
  kinds.forEach((k, row) => {
    a.geometry = k.lods[0].bark; b.geometry = k.lods[0].leaf; const R = k.radius * 1.02, H = k.height * 1.03, hh = IMP.el.map(e => Math.cos(e) * H / 2 + Math.sin(e) * R); info.push({ R, H, hh });
    for (let e = 0; e < 2; e++) for (let i = 0; i < 8; i++) {
      const az = i / 8 * Math.PI * 2, el = IMP.el[e]; cam.left = -R; cam.right = R; cam.top = hh[e]; cam.bottom = -hh[e]; cam.updateProjectionMatrix();
      cam.position.set(0, H / 2, 0).add(new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(0.01)); cam.up.set(0, 1, 0); cam.lookAt(0, H / 2, 0); cam.updateMatrixWorld();
      renderer.setRenderTarget(tmp); renderer.clear(); renderer.render(sc, cam);
      out.viewport.set((e * 8 + i) * cell, row * cell, cell, cell); out.scissor.copy(out.viewport); out.scissorTest = true;
      if (row === kinds.length - 1 && e === 1 && i === 7) for (const t of mips) t.generateMipmaps = true;
      renderer.setRenderTarget(out); renderer.render(sb, c0);
    }
  });
  out.viewport.set(0, 0, W, W); out.scissorTest = false;
  renderer.setRenderTarget(old); renderer.setClearColor(cc, ca); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = sh; tmp.dispose(); ml.dispose(); mb.dispose(); blit.dispose();
  return { map: out.textures[0], nmap: out.textures[1], info, size: W };
}
export function createImpostorMaterial(imp, kinds) {
  const v0 = imp.info.map((q, i) => new THREE.Vector4(q.R, q.H, kinds[i].d1, kinds[i].trans ?? 1)), v1 = imp.info.map(q => new THREE.Vector2(q.hh[0], q.hh[1])); while (v0.length < 16) { v0.push(new THREE.Vector4(1, 1, 1, 1)); v1.push(new THREE.Vector2(1, 1)); }
  const un = { uImp: { value: imp.map }, uImpN: { value: imp.nmap }, uV0: { value: v0 }, uV1: { value: v1 }, uLod: { value: new THREE.Vector4() }, uH: { value: 25 } };
  const vh = /* glsl */`uniform vec4 uV0[16]; uniform vec2 uV1[16]; varying vec2 vC; varying vec4 vF; varying vec4 vG; varying vec3 vR;`;
  const vm = shadow => /* glsl */`{ int k=int(iB.w+.5); vec4 q=uV0[k]; vec2 hh=uV1[k]; float s=iA.w; vec3 c=iA.xyz+vec3(0.,q.y*.5*s,0.);
    float d=distance(iA.xz,uEye.xz);
    ${shadow ? `vec3 D=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]); float hf=1./projectionMatrix[0][0]; float f=(hf<150.&&d<NEARS)?0.:1.; c-=D*q.x*s*.55;` : `vec3 D=normalize(cameraPosition-c); float f=smoothstep(q.z*.9,q.z*1.06,d);`}
    vec3 rt=normalize(vec3(D.z,0.,-D.x)+vec3(1e-6,0.,0.)), up=cross(D,rt); float sy=clamp(D.y,0.,1.), hy=max(hh.x,hh.y), hw=q.x;
    P=c+(rt*position.x*hw+up*position.y*hy)*s; N=normalize(D+vec3(0.,.4,0.));
    float g=gust(iA.xz)*uWind*max(0.,position.y+1.)*.5; P.xz+=uWindDir*g*g*q.y*.012;
    if(f<=0.) P=vec3(0.,-9e4,0.);
    vC=vec2(position.x,position.y*hy); float a=(atan(D.x,D.z)-iB.x)/6.2831853*8.; float i=floor(a); float ew=smoothstep(.22,.62,sy);
    vF=vec4(i,a-i,ew,iB.w); vG=vec4(iB.y,iB.z,iB.x,s); vR=vec3(hh,q.w); vW=P-uEye; vGN=N; vAux=vec4(1.,iB.y,iB.z,c.y); vFade=vec2(f,0.); }`;
  const fh = `uniform sampler2D uImp,uImpN; varying vec2 vC; varying vec4 vF; varying vec4 vG; varying vec3 vR;
    vec2 impUv(float fr,float el){ vec2 u=vec2(vC.x*.5+.5,vC.y/(el>.5?vR.y:vR.x)*.5+.5); if(u.y<0.||u.y>1.) discard; u=clamp(u,.004,.996); return (vec2(mod(fr,8.)+(el>.5?8.:0.),floor(vF.w+.5))+u)/16.; }`;
  const main = inject(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), un, { key: 'imp', vh, vm: vm(false), fh, fm: /* glsl */`{
      float dt=ign(gl_FragCoord.xy+5.588238*uFrame), d2=ign(gl_FragCoord.yx+19.7+3.31*uFrame), d3=fract(dt*7.13+d2*3.7); if(d2>=vFade.x) discard;
      float el=d3<vF.z?1.:0., fr=vF.x+(fract(d3*5.3+dt)<smoothstep(.25,.75,vF.y)?1.:0.); vec2 uv=impUv(fr,el); vec2 px=fwidth(vC)*vec2(.5,.5/vR.x)*256.; float mip=max(0.,log2(max(px.x,px.y)));
      vec4 a=textureLod(uImp,uv,mip-.4); float al=a.a*(1.+mip*.22); if(al<.34+.34*dt) discard; vec4 n=textureLod(uImpN,uv,mip); n.rgb/=max(n.a,.02);
      vec3 c=instTint(a.rgb/a.a,vG.x,vG.y); vec2 xy=n.xy*2.-1.; float z=sqrt(max(0.,1.-dot(xy,xy))); float an=fr/8.*6.2831853+vG.z, e=el>.5?${IMP.el[1]}:${IMP.el[0]};
      vec3 D=vec3(sin(an)*cos(e),sin(e),cos(an)*cos(e)),R=vec3(cos(an),0.,-sin(an)),Q=cross(D,R); gN=normalize(R*xy.x+Q*xy.y+D*z);
      float hh=(vC.y/vR.x*.5+.5); gAO=n.b*mix(.45,1.,smoothstep(.05,.8,hh)); c*=mix(.72,1.,n.b); gTr=.75*vR.z*mix(.35,1.,n.b); gTc=c*vec3(1.55,1.75,.55)+c.g*vec3(.10,.10,0.); gRough=.9; gSpec=.3; diffuseColor=vec4(c,1.); }` });
  const depth = inject(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), un, { key: 'impD', vh, vm: vm(true).replace('NEARS', '79.'), fh, fm: 'if(texture2D(uImp,impUv(vF.x+step(.5,vF.y),step(.5,vF.z))).a<.4) discard;' });
  main.shadowSide = THREE.DoubleSide;   // the cards face the sun; by default three draws only back faces into shadow maps, which left distant trees without shadows
  return { main, depth };
}
