// Hillaire-style atmosphere: transmittance, multiple scattering and sky-view LUTs (sun + moon), sky mesh, environment map.
import * as THREE from 'three';
import { Pass, rt } from './pass.js';

const RB = 6360, RT = 6460, H0 = 0.12;                    // km
const RAY = [5.802e-3, 13.558e-3, 33.1e-3], MIE_S = 3.996e-3, MIE_E = 4.44e-3, OZ = [0.65e-3, 1.881e-3, 0.085e-3];

export const ATMO = /* glsl */`
#define PI 3.14159265
const float RB=6360., RT=6460.;
const vec3 RAY=vec3(5.802e-3,13.558e-3,33.1e-3), OZ=vec3(0.65e-3,1.881e-3,0.085e-3);
uniform float uTurb;
void medium(float h,out vec3 sr,out float sm,out vec3 ext){ float dr=exp(-h/8.),dm=exp(-h/1.2)*uTurb,dz=max(0.,1.-abs(h-25.)/15.);
  sr=RAY*dr; sm=3.996e-3*dm; ext=sr+4.44e-3*dm+OZ*dz; }
float raySph(float r,float mu,float R){ float d=r*r*(mu*mu-1.)+R*R; return d<0.?-1.:-r*mu+sqrt(d); }
bool hitsGround(float r,float mu){ return mu<0. && r*r*(mu*mu-1.)+RB*RB>=0.; }
vec2 tUv(float r,float mu){ float H=sqrt(RT*RT-RB*RB),rho=sqrt(max(0.,r*r-RB*RB)),d=max(0.,-r*mu+sqrt(max(0.,r*r*(mu*mu-1.)+RT*RT)));
  float a=RT-r,b=rho+H; return vec2((d-a)/(b-a),rho/H); }
`;
export const SKY_SAMPLE = /* glsl */`
vec2 skyUv(vec3 d){ float e=asin(clamp(d.y,-1.,1.)); return vec2(atan(d.x,d.z)/6.2831853+.5,.5+.5*sign(e)*sqrt(abs(e)/1.5707963)); }
vec3 skyLut(sampler2D t,vec3 d){ return textureLod(t,skyUv(d),0.).rgb; }
vec3 skyAbove(sampler2D t,vec3 d){ d.y=max(d.y,.012); return skyLut(t,normalize(d)); }
`;

export function sunTransmittance(elevRad, turb, out = [0, 0, 0]) {
  const r0 = RB + H0, mu = Math.sin(elevRad), N = 48;
  const disc = r0 * r0 * (mu * mu - 1) + RT * RT, L = -r0 * mu + Math.sqrt(disc);
  let dr = 0, dm = 0, dz = 0;
  for (let i = 0; i < N; i++) {
    const t0 = (i / N) ** 2 * L, t1 = ((i + 1) / N) ** 2 * L, t = (t0 + t1) / 2, h = Math.max(0, Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * mu) - RB), dt = t1 - t0;
    dr += Math.exp(-h / 8) * dt; dm += Math.exp(-h / 1.2) * dt; dz += Math.max(0, 1 - Math.abs(h - 25) / 15) * dt;
  }
  const vis = THREE.MathUtils.smoothstep(elevRad, -0.022, 0.006);
  for (let i = 0; i < 3; i++) out[i] = vis * Math.exp(-(RAY[i] * dr + MIE_E * turb * dm + OZ[i] * dz));
  return out;
}

export function createAtmosphere(ctx) {
  const { renderer } = ctx;
  const S = {   // shared uniforms
    uTurb: { value: 1 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunE: { value: new THREE.Vector3() },
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonE: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() },
  };
  const tRT = rt(256, 64), msRT = rt(32, 32), skyRT = rt(256, 192), eqRT = rt(1024, 512);
  skyRT.texture.wrapS = THREE.RepeatWrapping;
  eqRT.texture.mapping = THREE.EquirectangularReflectionMapping; eqRT.texture.wrapS = THREE.RepeatWrapping;

  const tPass = new Pass(ATMO + `void main(){ float H=sqrt(RT*RT-RB*RB),rho=vUv.y*H,r=sqrt(rho*rho+RB*RB),a=RT-r,b=rho+H,d=a+vUv.x*(b-a);
    float mu=d==0.?1.:clamp((H*H-rho*rho-d*d)/(2.*r*d),-1.,1.); vec3 od=vec3(0.),sr,e; float sm;
    for(int i=0;i<40;i++){ float t=(float(i)+.5)/40.*d; medium(max(0.,sqrt(r*r+t*t+2.*r*mu*t)-RB),sr,sm,e); od+=e*d/40.; } o=vec4(exp(-od),1.); }`, { uTurb: S.uTurb });

  const msPass = new Pass(ATMO + `uniform sampler2D uT;
    vec3 sunT(float r,float mu){ return hitsGround(r,mu)?vec3(0.):textureLod(uT,tUv(r,mu),0.).rgb; }
    void main(){ float mus=vUv.x*2.-1.,r=RB+.01+vUv.y*(RT-RB-.02); vec3 L=vec3(0.),F=vec3(0.),sd=vec3(sqrt(1.-mus*mus),mus,0.);
    for(int i=0;i<8;i++)for(int j=0;j<8;j++){ float ct=1.-2.*(float(i)+.5)/8.,ph=6.2831853*(float(j)+.5)/8.,st=sqrt(1.-ct*ct); vec3 w=vec3(st*cos(ph),ct,st*sin(ph));
      bool g=hitsGround(r,ct); float len=g?-r*ct-sqrt(max(0.,r*r*(ct*ct-1.)+RB*RB)):raySph(r,ct,RT); vec3 T=vec3(1.),sr,e; float sm,dt=len/20.;
      for(int k=0;k<20;k++){ float t=(float(k)+.5)*dt; vec3 p=vec3(0.,r,0.)+w*t; float q=length(p); medium(max(0.,q-RB),sr,sm,e); vec3 st2=exp(-e*dt),s=sr+sm;
        vec3 I=(s-s*st2)/max(e,1e-7); L+=T*I*sunT(q,dot(p,sd)/q)/(4.*PI); F+=T*I; T*=st2; }
      if(g){ vec3 n=normalize(vec3(0.,r,0.)+w*len); L+=T*sunT(RB+.001,dot(n,sd))*max(0.,dot(n,sd))*.18/PI; } }
    L/=64.; F/=64.; o=vec4(L/(1.-min(F,vec3(.95))),1.); }`, { uTurb: S.uTurb, uT: tRT.texture });

  const skyPass = new Pass(ATMO + `uniform sampler2D uT,uMS; uniform vec3 uSunDir,uSunE,uMoonDir,uMoonE,uGlow;
    vec3 sunT(float r,float mu){ float c=smoothstep(-.012,.004,mu+sqrt(max(0.,1.-RB*RB/(r*r)))); return c*textureLod(uT,tUv(r,max(mu,-sqrt(max(0.,1.-RB*RB/(r*r)))+1e-4)),0.).rgb; }
    vec3 ms(float r,float mu){ return textureLod(uMS,vec2(mu*.5+.5,(r-RB)/(RT-RB)),0.).rgb; }
    float hg(float g,float c){ return (1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*c,1.5)); }
    void main(){ float az=(vUv.x-.5)*6.2831853,v=vUv.y*2.-1.,el=sign(v)*v*v*1.5707963; vec3 w=vec3(cos(el)*sin(az),sin(el),cos(el)*cos(az));
    float r=RB+${H0}; bool g=hitsGround(r,w.y); float len=g?-r*w.y-sqrt(max(0.,r*r*(w.y*w.y-1.)+RB*RB)):raySph(r,w.y,RT);
    float cs=dot(w,uSunDir),cm=dot(w,uMoonDir); vec3 L=vec3(0.),T=vec3(1.),sr,e; float sm,prev=0.;
    float prS=3./(16.*PI)*(1.+cs*cs),pmS=.85*hg(.78,cs)+.15*hg(.3,cs),prM=3./(16.*PI)*(1.+cm*cm),pmM=.85*hg(.78,cm)+.15*hg(.3,cm);
    for(int i=0;i<40;i++){ float t1=float(i+1)/40.; t1=t1*t1*len; float dt=t1-prev,t=prev+dt*.5; prev=t1; vec3 p=vec3(0.,r,0.)+w*t; float q=length(p); vec3 n=p/q;
      medium(max(0.,q-RB),sr,sm,e); vec3 st=exp(-e*dt); float ms1=dot(n,uSunDir),ms2=dot(n,uMoonDir);
      vec3 s=uSunE*(sunT(q,ms1)*(sr*prS+sm*pmS)+ms(q,ms1)*(sr+sm)) + uMoonE*(sunT(q,ms2)*(sr*prM+sm*pmM)+ms(q,ms2)*(sr+sm));
      L+=T*(s-s*st)/max(e,vec3(1e-7)); T*=st; }
    L+=uGlow*(.55+.9*exp(-max(w.y,0.)*5.)); o=vec4(L,1.); }`, { ...S, uT: tRT.texture, uMS: msRT.texture });

  // Sun ground light, used for the bounce in the lower hemisphere of the environment map.
  const env = { uSky: skyRT.texture, uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKeyE: { value: new THREE.Vector3() }, uCover: { value: 0.4 } };
  const eqPass = new Pass(SKY_SAMPLE + `uniform sampler2D uSky; uniform vec3 uKeyDir,uKeyE; uniform float uCover;
    void main(){ float ph=(vUv.x-.5)*6.2831853,th=(vUv.y-.5)*3.14159265; vec3 d=vec3(cos(th)*cos(ph),sin(th),cos(th)*sin(ph));
    vec3 z=skyLut(uSky,vec3(0.,1.,0.)),avg=z*.5; for(int i=0;i<6;i++){ float a=float(i)*1.0472; avg+=skyLut(uSky,normalize(vec3(sin(a),.5,cos(a))))*.0833; }
    vec3 c=skyAbove(uSky,d); float up=smoothstep(.02,.35,d.y); vec3 cl=avg*.9+uKeyE*.045*(1.+2.*pow(max(0.,dot(d,uKeyDir)),4.)); c=mix(c,cl,uCover*.6*up);
    vec3 grd=vec3(.085,.09,.045)*(uKeyE*max(uKeyDir.y,.05)/3.14159+avg)*1.25; c=mix(grd,c,smoothstep(-.12,.02,d.y)); o=vec4(min(c,vec3(30.)),1.); }`, env);

  const pmrem = new THREE.PMREMGenerator(renderer); let pmRT = null;

  // Sky mesh: part of the scene so that mirror passes see it too. Draws only where depth is empty.
  const SU = { ...S, uSky: { value: skyRT.texture }, uStars: { value: 0 }, uTime: { value: 0 }, uDisc: { value: new THREE.Vector3() }, uMoonDisc: { value: new THREE.Vector3() }, uMain: { value: 0 },
    uNoise: { value: null }, uCoverage: { value: .4 }, uKeyDir: env.uKeyDir, uKeyE: env.uKeyE, uCloudOff: { value: new THREE.Vector2() }, uCloudAmb: { value: new THREE.Vector3() } };
  const sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth, toneMapped: false, uniforms: SU,
    vertexShader: `in vec3 position; uniform mat4 projectionMatrix,viewMatrix; out vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=vec4(p.xy,p.w*.999999,p.w); }`,
    fragmentShader: `precision highp float; precision highp sampler3D; in vec3 vD; layout(location=0) out vec4 o; ${SKY_SAMPLE}
    uniform sampler2D uSky; uniform sampler3D uNoise; uniform vec3 uSunDir,uMoonDir,uDisc,uMoonDisc,uKeyDir,uKeyE,uCloudAmb; uniform float uStars,uTime,uMain,uCoverage; uniform vec2 uCloudOff;
    float h1(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
    vec3 stars(vec3 d){ vec3 c=vec3(0.); for(int k=0;k<2;k++){ float s=k==0?95.:210.; vec3 q=d*s,i=floor(q); float r=h1(i+float(k)*17.); if(r>(k==0?.988:.982)){ vec3 f=vec3(h1(i+3.1),h1(i+7.7),h1(i+5.3))*.6+.2;
        float dd=length(normalize(i+f)-d)*s; float m=pow(h1(i+9.9),5.)*(k==0?2.2:.7)+.12; float tw=.8+.2*sin(uTime*(2.+5.*h1(i+1.7))+r*900.);
        c+=mix(vec3(1.,.82,.62),vec3(.7,.82,1.),h1(i+2.2))*m*tw*exp(-dd*dd*(k==0?95.:45.)); } }
      float band=exp(-pow(dot(d,normalize(vec3(.55,.35,.75)))*3.4,2.)); float n=textureLod(uNoise,d*1.3+.2,0.).a*.6+textureLod(uNoise,d*3.1,0.).a*.4; c+=vec3(.55,.62,.85)*band*smoothstep(.35,.8,n)*.05; return c; }
    void main(){ vec3 d=normalize(vD); vec3 c=skyAbove(uSky,d); float hz=smoothstep(-.005,.02,d.y);
      if(uStars>0.) c+=stars(d)*uStars*smoothstep(.0,.25,d.y);
      float cs=dot(d,uSunDir),a=acos(clamp(cs,-1.,1.)); float disc=smoothstep(.0076,.0064,a); float mu=sqrt(max(0.,1.-a*a/5.3e-5)); c+=uDisc*disc*(.45+.55*mu)*hz;
      float am=acos(clamp(dot(d,uMoonDir),-1.,1.)); if(am<.013){ vec3 r=normalize(cross(vec3(0.,1.,0.),uMoonDir)),u=cross(uMoonDir,r); vec2 p=vec2(dot(d,r),dot(d,u))/.0115; float q=dot(p,p); vec3 n=vec3(p,sqrt(max(0.,1.-q)));
        float mare=textureLod(uNoise,n*.23+.35,0.).a*.7+textureLod(uNoise,n*.7,0.).g*.3; float l=clamp(dot(n,normalize(vec3(-.45,.2,.85))),0.,1.); c=mix(c,c*.3+uMoonDisc*mix(.42,1.,smoothstep(.38,.62,mare))*pow(l,.55),smoothstep(1.,.93,q)); }
      if(uMain<.5&&d.y>.02){ vec2 p=d.xz/d.y*700.*min(1.,d.y*8.+.2); float den=0.; for(int i=0;i<3;i++){ vec3 q=vec3(p+d.xz/d.y*float(i)*70.+uCloudOff,float(i)*110.).xzy/2600.; vec4 n=textureLod(uNoise,q,1.); float w=textureLod(uNoise,vec3(q.xz*.29,.37),1.).a; den+=max(0.,n.r*(.62+.38*n.g)-(1.09-uCoverage*(.55+.9*w)))*2.6; }
        float al=(1.-exp(-den*3.))*smoothstep(.02,.16,d.y); c=mix(c,uCloudAmb*1.1+uKeyE*(.07+.5*pow(max(0.,cs),10.))*exp(-den*.9),al); }
      o=vec4(c,1.); }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = 900; sky.name = 'sky'; sky.matrixAutoUpdate = false; sky.castShadow = sky.receiveShadow = false; sky.raycast = () => {};

  let lastTurb = -1;
  return {
    S, SU, sky, skyTex: skyRT.texture, tTex: tRT.texture, env,
    updateLuts() {
      if (Math.abs(S.uTurb.value - lastTurb) > 1e-3) { lastTurb = S.uTurb.value; tPass.render(renderer, tRT); msPass.render(renderer, msRT); }
      skyPass.render(renderer, skyRT);
    },
    updateEnv(scene) {
      eqPass.render(renderer, eqRT); const p = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false;
      pmRT = pmrem.fromEquirectangular(eqRT.texture, pmRT); renderer.shadowMap.needsUpdate = p; scene.environment = pmRT.texture;
    },
  };
}
