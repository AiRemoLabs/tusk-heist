// Tiling ground textures, painted by the GPU once at load. Layers:
// 0 grass, 1 leaf litter, 2 laterite soil, 3 rock, 4 mud, 5 asphalt, 6 river pebbles, 7 forest canopy seen from far away.
// albedo array: rgb = sqrt(linear albedo), a = height. normal array: rg = slope, b = roughness, a = cavity.
import * as THREE from 'three';

const NOISE = /* glsl */`
uint hs(uint x){x^=x>>16;x*=0x7feb352dU;x^=x>>15;x*=0x846ca68bU;x^=x>>16;return x;}
uvec3 h3(ivec2 c,int s){uint a=hs(uint(c.x)+hs(uint(c.y)+hs(uint(s)*747796405U)));uint b=hs(a+1U);return uvec3(a,b,hs(b+7U));}
vec3 r3(ivec2 c,int s){return vec3(h3(c,s)>>8)/16777215.;}
ivec2 wrap(ivec2 c,int p){return ((c%p)+p)%p;}
float gn(vec2 p,int per,int s){ivec2 i=ivec2(floor(p));vec2 f=p-floor(p),u=f*f*f*(f*(f*6.-15.)+10.);
 #define G(o) (dot(vec2(cos(r3(wrap(i+o,per),s).x*6.2832),sin(r3(wrap(i+o,per),s).x*6.2832)),f-vec2(o)))
 return 1.45*mix(mix(G(ivec2(0,0)),G(ivec2(1,0)),u.x),mix(G(ivec2(0,1)),G(ivec2(1,1)),u.x),u.y);}
float fbm(vec2 uv,int f,int o,int s){float a=.5,r=0.;for(int i=0;i<o;i++){r+=a*gn(uv*float(f),f,s+i*13);f*=2;a*=.5;}return r;}
float rdg(vec2 uv,int f,int o,int s){float a=.5,r=0.;for(int i=0;i<o;i++){float n=1.-abs(gn(uv*float(f),f,s+i*13))*1.4;r+=a*n*n;f*=2;a*=.5;}return r;}
vec4 wor(vec2 uv,int f,int s){vec2 p=uv*float(f);ivec2 i=ivec2(floor(p));vec2 q=p-floor(p);float a=9.,b=9.;vec2 id=vec2(0.);
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ivec2 o=ivec2(x,y);vec3 r=r3(wrap(i+o,f),s);float d=length(vec2(o)+r.xy*.9+.05-q);if(d<a){b=a;a=d;id=vec2(r.z,fract(r.x*17.3+r.y*5.1));}else if(d<b)b=d;}return vec4(a,b,id);}
`;
const HEIGHT = NOISE + /* glsl */`
in vec2 vUv;uniform int L;out vec4 o;
void grass(vec2 uv){float h=.12+.1*fbm(uv,6,4,3),id=0.,tip=0.,kind=0.;
 for(int l=0;l<13;l++){int f=l<5?17:l<10?27:36;vec2 p=uv*float(f)+vec2(.37,.71)*float(l);ivec2 i=ivec2(floor(p));vec2 q=p-floor(p);
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ivec2 c=ivec2(x,y);vec3 r=r3(wrap(i+c,f),50+l),r2=r3(wrap(i+c,f),90+l);
   float a=r.z*6.2832;vec2 d=vec2(cos(a),sin(a)),v=q-vec2(c)-r.xy;float t=dot(v,d);float len=.9+.9*r2.x;if(t<0.||t>len)continue;t/=len;
   float w=dot(v,vec2(-d.y,d.x))+(r2.y-.5)*1.1*t*t;float wd=mix(.075,.012,t);float e=abs(w)/wd;if(e>1.)continue;
   float hh=.2+.62*(float(l)/13.)*.55+.42*sin(t*2.6)*(.5+.5*r2.z)-.07*e*e;if(hh>h){h=hh;id=r2.z;tip=t;kind=r2.y;}}}
 o=vec4(h,id,tip,kind);}
void litter(vec2 uv){float soil=.16+.13*fbm(uv,7,5,3);float h=soil,id=-1.,rib=0.,k=0.;
 for(int l=0;l<12;l++){int f=l<4?7:l<9?11:16;vec2 p=uv*float(f)+vec2(.43,.19)*float(l);ivec2 i=ivec2(floor(p));vec2 q=p-floor(p);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ivec2 c=ivec2(x,y);vec3 r=r3(wrap(i+c,f),150+l),r2=r3(wrap(i+c,f),190+l);if(r2.x>.86)continue;
   float a=r.z*6.2832;vec2 d=vec2(cos(a),sin(a)),v=q-vec2(c)-r.xy*.9;float t=dot(v,d)/(.34+.2*r2.y),w=dot(v,vec2(-d.y,d.x));w+=(r2.z-.5)*.25*t*t;
   if(abs(t)>1.)continue;float wd=(.09+.1*r2.x)*pow(1.-t*t,.75)*(1.-.35*t);float e=abs(w)/wd;if(e>1.)continue;
   float hh=.22+.045*float(l)+.16*(r2.y-.5)*t+.13*e*e*(r2.z)-.03*smoothstep(.12,0.,e)+.05*sin((t*5.+e*2.)*3.)*.25;if(hh>h){h=hh;id=r2.z;rib=max(smoothstep(.13,.03,e),.5*smoothstep(.12,.0,abs(fract(t*4.+e*1.2)-.5)*.6));k=r2.y;}}}
 {vec4 w=wor(uv+.02*vec2(fbm(uv,8,2,5),fbm(uv,8,2,6)),5,77);}
 o=vec4(h,id,rib,k);}
void laterite(vec2 uv){vec2 w=uv+.012*vec2(gn(uv*9.,9,1),gn(uv*9.,9,2));float h=.42+.34*fbm(w,4,8,3);vec4 a=wor(w,34,4),b=wor(uv,70,5),c=wor(uv,15,6);
 float peb=0.;float s;s=.34*sqrt(max(0.,1.-pow(a.x/(.16+.24*a.z),2.)))*step(.8,a.w);peb=max(peb,s*.4);s=.3*sqrt(max(0.,1.-pow(b.x/.34,2.)))*step(.68,b.w);peb=max(peb,s*.3);s=sqrt(max(0.,1.-pow(c.x/(.1+.2*c.z),2.)))*step(.86,c.w);peb=max(peb,s*.3);
 float cr=wor(w+.02*fbm(uv,6,3,9),7,8).y-wor(w+.02*fbm(uv,6,3,9),7,8).x;h-=.05*smoothstep(.05,0.,cr)*smoothstep(-.05,.25,fbm(uv,3,2,31));
 o=vec4(h+peb,peb>.02?a.z:0.,fbm(uv,3,6,20)*.5+.5,smoothstep(.0,.08,peb));}
void rock(vec2 uv){vec2 w=uv+.13*vec2(fbm(uv,3,6,1),fbm(uv,3,6,2));float h=.3+.62*rdg(w,3,8,3)-.2;vec4 a=wor(w,4,4),b=wor(w+.03*fbm(uv,8,3,7),9,5);
 float c1=smoothstep(.05,0.,a.y-a.x)*smoothstep(-.15,.15,fbm(uv,4,3,18)),c2=smoothstep(.07,0.,b.y-b.x)*smoothstep(-.1,.2,fbm(uv,3,2,8));h+=.13*(a.z-.5)+.07*(b.z-.5);h-=.22*c1+.12*c2;h+=.09*fbm(uv,24,5,9);
 o=vec4(clamp(h+.12,0.,1.),max(c1,c2*.7),fbm(uv,4,6,20)*.5+.5,fbm(uv*vec2(1.,1.),40,3,30)*.5+.5);}
void mud(vec2 uv){vec2 w=uv+.03*vec2(fbm(uv,4,3,1),fbm(uv,4,3,2));float h=.5+.36*fbm(w,3,6,3);vec4 a=wor(w,8,5);h-=.1*smoothstep(.26,.1,a.x)*step(.5,a.z);h+=.03*fbm(uv,30,4,6);float peb=.12*sqrt(max(0.,1.-pow(wor(uv,24,9).x/.2,2.)))*step(.8,wor(uv,24,9).w);
 o=vec4(h+peb,fbm(uv,5,5,20)*.5+.5,peb*8.,0.);}
void asphalt(vec2 uv){vec4 a=wor(uv,62,3),b=wor(uv,104,4);float s=.3*(1.-smoothstep(.1,.55,a.x))*(.5+.5*a.z)+.16*(1.-smoothstep(.1,.5,b.x))*b.z;float h=.45+s+.1*fbm(uv,5,5,6);
 o=vec4(h,a.z,fbm(uv,3,6,20)*.5+.5,smoothstep(.45,.2,a.x));}
void pebbles(vec2 uv){vec2 w=uv+.006*vec2(gn(uv*20.,20,1),gn(uv*20.,20,2));float h=.12+.08*fbm(uv,10,4,3),id=0.,m=0.;
 for(int l=0;l<4;l++){int f=l==0?6:l==1?11:l==2?20:38;vec4 a=wor(w+float(l)*.13,f,10+l);float R=.36+.2*a.z;float e=min(a.x/R,1.);float d=sqrt(max(0.,1.-e*e))*(l==0?.62:l==1?.44:l==2?.3:.2)*(.7+.5*a.w)*smoothstep(0.,.12,a.y-a.x)*step(l==0?.45:.15,a.w);if(d+.1>h&&d>0.02){h=d+.1;id=a.z;m=1.;}}
 o=vec4(h,id,m,fbm(uv,30,4,20)*.5+.5);}
void canopy(vec2 uv){float h=.05,id=0.,k=0.;vec2 w=uv+.004*vec2(fbm(uv,40,3,1),fbm(uv,40,3,2));
 for(int l=0;l<4;l++){int f=l==0?8:l==1?12:l==2?17:24;vec4 a=wor(w+float(l)*.21,f,10+l);float R=.5+.16*a.z;float e=min(a.x/R,1.);float d=sqrt(max(0.,1.-e*e))*(l==0?.62:l==1?.55:l==2?.44:.34)*(.55+.55*a.w);if(d>h){h=d;id=a.z;k=a.w;}}
 h+=.16*fbm(uv,48,4,5)+.05*(1.-wor(uv,90,6).x);o=vec4(clamp(h,0.,1.),id,k,fbm(uv,5,4,20)*.5+.5);}
void main(){if(L==0)grass(vUv);else if(L==1)litter(vUv);else if(L==2)laterite(vUv);else if(L==3)rock(vUv);else if(L==4)mud(vUv);else if(L==5)asphalt(vUv);else if(L==6)pebbles(vUv);else canopy(vUv);}`;
const PAINT = NOISE + /* glsl */`
in vec2 vUv;uniform int L;uniform bool nrm;uniform sampler2D tA;uniform float relief;out vec4 o;
float H(ivec2 c){return texelFetch(tA,wrap(c,1024),0).r;}
void main(){ivec2 c=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(tA,c,0);float h=a.r;vec2 uv=vUv;
 float av=0.;for(int i=0;i<16;i++){float t=float(i)*2.4,r=2.+float(i)*1.5;av+=H(c+ivec2(cos(t)*r,sin(t)*r));}av/=16.;float cav=clamp(1.+(h-av)*2.6,.25,1.15);
 float n1=fbm(uv,5,5,60),n2=fbm(uv,40,4,70);vec3 col;float ro=.9;
 if(L==0){vec3 g=mix(vec3(.045,.085,.016),vec3(.12,.17,.035),a.y);g=mix(g,vec3(.26,.22,.085),smoothstep(.72,.95,a.w)*.85);g*=mix(.5,1.25,a.z);g=mix(g,vec3(.2,.19,.07),smoothstep(.75,1.,a.z)*.35);
  col=h<.24?vec3(.075,.05,.028)*(1.+n2):g;col*=mix(.32,1.,smoothstep(.15,.75,h))*(1.+.3*n1);ro=mix(.95,.62,smoothstep(.3,.7,h));}
 else if(L==1){vec3 l=mix(vec3(.085,.052,.03),vec3(.19,.12,.065),a.w);l=mix(l,vec3(.055,.037,.026),step(a.y,.4));l=mix(l,vec3(.27,.2,.1),step(.9,a.y));l=mix(l,vec3(.1,.13,.035),step(.955,a.y));l*=1.+.35*a.z+.5*n2;
  col=a.y<0.?vec3(.05,.031,.019)*(1.+n2):l;col*=mix(.3,1.05,smoothstep(.12,.7,h));ro=a.y<0.?.95:.72;}
 else if(L==2){col=mix(vec3(.2,.082,.042),vec3(.35,.175,.095),a.z);col=mix(col,vec3(.16,.055,.028),smoothstep(.55,.25,h));col=mix(col,mix(vec3(.2,.075,.045),vec3(.36,.24,.17),a.y),a.w*.75);col*=1.+.35*n2;ro=.93;}
 else if(L==3){col=mix(vec3(.13,.12,.108),vec3(.29,.265,.235),a.z);col=mix(col,vec3(.2,.15,.105),smoothstep(.0,.35,n1)*.5);col*=mix(.75,1.25,a.w);float lich=smoothstep(.18,.3,fbm(uv,7,6,80));col=mix(col,vec3(.3,.31,.25),lich*.45);col*=1.-.7*a.y;col*=mix(.55,1.1,smoothstep(.1,.6,h));ro=mix(.82,.94,a.w);}
 else if(L==4){col=mix(vec3(.075,.045,.026),vec3(.15,.095,.058),a.y);col*=mix(.7,1.15,smoothstep(.3,.7,h));col=mix(col,vec3(.2,.17,.14),min(a.z,1.)*.6);ro=mix(.35,.75,smoothstep(.35,.62,h));}
 else if(L==5){col=mix(vec3(.035,.035,.037),vec3(.066,.064,.062),a.z);col=mix(col,mix(vec3(.07),vec3(.17,.165,.16),a.y),a.w*.55);col*=1.+.4*n2;ro=mix(.92,.72,a.w);}
 else if(L==6){vec3 p=mix(vec3(.1,.095,.09),vec3(.32,.29,.25),a.y);p=mix(p,vec3(.22,.13,.09),step(.8,fract(a.y*7.3)));p*=.75+.6*a.w;col=a.z<.5?vec3(.11,.085,.06)*(1.+n2):p;col*=mix(.35,1.1,smoothstep(.1,.45,h));ro=.7;}
 else{col=mix(vec3(.022,.042,.012),vec3(.06,.088,.022),a.y);col=mix(col,vec3(.095,.1,.028),step(.88,a.z)*.7);col*=mix(.25,1.25,smoothstep(.08,.62,h))*(1.+.6*n2)*(1.+.5*n1);ro=.85;}
 if(!nrm){o=vec4(sqrt(clamp(col,0.,1.)),h);return;}
 vec2 g=vec2(H(c+ivec2(1,0))-H(c-ivec2(1,0)),H(c+ivec2(0,1))-H(c-ivec2(0,1)))*512.*relief;g/=sqrt(1.+dot(g,g));o=vec4(g*-.5+.5,ro,cav/1.15);}`;
const NOISEFRAG = NOISE + /* glsl */`in vec2 vUv;out vec4 o;void main(){vec2 u=vUv;o=vec4(fbm(u,4,7,1)*.62+.5,fbm(u,8,6,40)*.62+.5,clamp(1.-abs(fbm(u+.03*vec2(fbm(u,6,3,5),fbm(u,6,3,6)),5,5,80))*2.6,0.,1.),wor(u+.02*fbm(u,6,4,9),12,3).y-wor(u+.02*fbm(u,6,4,9),12,3).x);}`;

export function createTerrainTextures(renderer) {
  const S = 1024, scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const vs = 'out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
  const mat = fs => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { L: { value: 0 }, nrm: { value: false }, tA: { value: null }, relief: { value: 1 } } });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const mip = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.colorSpace = THREE.NoColorSpace; };
  const tmp = new THREE.WebGLRenderTarget(S, S, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  const mk = () => { const t = new THREE.WebGLArrayRenderTarget(S, S, 8, { depthBuffer: false }); mip(t.texture); return t; };
  const alb = mk(), nrm = mk(), noi = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false }); mip(noi.texture);
  const mh = mat(HEIGHT), mp = mat(PAINT), mn = mat(NOISEFRAG), old = renderer.getRenderTarget(), tm = renderer.toneMapping, sh = renderer.shadowMap.autoUpdate; renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.autoUpdate = false;
  const draw = (m, t, l) => { quad.material = m; renderer.setRenderTarget(t, l); renderer.render(scene, cam); };
  mp.uniforms.tA.value = tmp.texture;
  // relief: height range divided by tile size
  [.055, .05, .035, .16, .05, .012, .11, .17].forEach((r, l) => { mh.uniforms.L.value = mp.uniforms.L.value = l; mp.uniforms.relief.value = r; draw(mh, tmp, 0); mp.uniforms.nrm.value = false; draw(mp, alb, l); mp.uniforms.nrm.value = true; draw(mp, nrm, l); });
  draw(mn, noi, 0);
  renderer.setRenderTarget(old); renderer.toneMapping = tm; renderer.shadowMap.autoUpdate = sh; tmp.dispose(); mh.dispose(); mp.dispose(); mn.dispose(); quad.geometry.dispose();
  return { albedo: alb.texture, normal: nrm.texture, noise: noi.texture };
}
