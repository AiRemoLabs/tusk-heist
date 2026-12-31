// Terrain surface: a MeshStandardMaterial whose colour, normal, roughness and occlusion come from the maps and tiling layers.
import * as THREE from 'three';

const VERT_PARS = /* glsl */`
uniform highp sampler2D tH, tHF, tN, tNF; uniform vec3 uLodCam; uniform float uK;
float terrainH(vec2 p){ return max(abs(p.x),abs(p.y)) < 1023. ? textureLod(tH,(p+1024.)/2048.,0.).r : textureLod(tHF,(p+4096.)/8192.,0.).r; }
vec3 terrainPos(vec2 g, mat4 m, out vec2 w){
  float s = m[0][0]; vec2 o = m[3].xz; w = o + g*s;
  float d = distance(uLodCam, vec3(w.x, terrainH(w), w.y));
  float k = clamp((d/(uK*s) - .85)/.14, 0., 1.);
  vec2 odd = fract(g*.5)*2.; w -= odd*s*k;
  return vec3((w.x-o.x)/s, terrainH(w)/s, (w.y-o.y)/s);
}`;

const FRAG_PARS = /* glsl */`
precision highp sampler2DArray;
uniform sampler2D tN, tNF, tMask, tRoad, tNoise; uniform sampler2DArray tAlb, tNrm;
varying vec3 vW;
struct Lay { vec3 a; float h; vec2 n; float r; float c; };
struct Sur { vec3 a; float h; vec3 n; float r; float c; };
vec2 gDx, gDy, gSu, gSx, gSy; float gSide; vec4 gMac;
Lay layAt(int l, float size, vec2 P, vec2 gDx, vec2 gDy){                        // two rotated scales, swapped by low-frequency noise, hide the tiling
  float s = 1./size; vec2 u = P*s, v = mat2(.788,.616,-.616,.788)*P*s*.61 + .37;
  mat2 R = mat2(.788,.616,-.616,.788);
  vec4 a = textureGrad(tAlb, vec3(u,l), gDx*s, gDy*s), a2 = textureGrad(tAlb, vec3(v,l), R*gDx*s*.61, R*gDy*s*.61);
  vec4 n = textureGrad(tNrm, vec3(u,l), gDx*s, gDy*s), n2 = textureGrad(tNrm, vec3(v,l), R*gDx*s*.61, R*gDy*s*.61);
  float t = smoothstep(.35,.65, gMac.y + (a2.a-a.a)*.55);
  vec2 q = (n.xy*2.-1.), q2 = transpose(R)*(n2.xy*2.-1.);
  a = mix(a,a2,t); n = mix(n,n2,t);
  return Lay(a.rgb*a.rgb, a.a, mix(q,q2,t), n.b, n.a*1.15);
}
// steep ground is projected from the side, so soil on cut banks does not smear
Lay lay(int l, float size){
  if (gSide <= 0.) return layAt(l, size, vW.xz, gDx, gDy);
  Lay b = layAt(l, size, gSu, gSx, gSy); if (gSide >= 1.) return b;
  Lay a = layAt(l, size, vW.xz, gDx, gDy); float t = smoothstep(.3,.7, gSide + (b.h-a.h)*.6);
  return Lay(mix(a.a,b.a,t), mix(a.h,b.h,t), mix(a.n,b.n,t), mix(a.r,b.r,t), mix(a.c,b.c,t));
}
void over(inout Sur s, Lay l, float w, vec3 N, float str){
  if (w <= 0.) return;
  float x = w + (l.h - s.h)*1.1*4.*w*(1.-w), t = smoothstep(.28,.72,x);
  vec3 n = normalize(N + vec3(l.n.x,0.,l.n.y)*str);
  s.a = mix(s.a,l.a,t); s.h = mix(s.h,l.h,t); s.n = mix(s.n,n,t); s.r = mix(s.r,l.r,t); s.c = mix(s.c,l.c,t);
}
void triRock(vec3 N, float dist, out Sur s){
  vec3 b = pow(abs(N), vec3(5.)); b /= b.x+b.y+b.z;
  vec3 X = dFdx(vW), Y = dFdy(vW); vec3 col = vec3(0.); vec3 nn = vec3(0.); float h = 0., r = 0., c = 0.;
  vec3 col2 = vec3(0.); float cav = 1.;
  for (int i=0;i<3;i++){
    float w = b[i]; if (w < .03) continue;
    vec2 u = i==0? vW.zy : i==1? vW.xz : vW.xy, dx = i==0? X.zy : i==1? X.xz : X.xy, dy = i==0? Y.zy : i==1? Y.xz : Y.xy;
    vec4 a1 = textureGrad(tAlb, vec3(u/3.1,3.), dx/3.1, dy/3.1), a2 = textureGrad(tAlb, vec3(u/13.7+.31,3.), dx/13.7, dy/13.7), a3 = textureGrad(tAlb, vec3(u/57.+.67,3.), dx/57., dy/57.);
    vec4 n1 = textureGrad(tNrm, vec3(u/3.1,3.), dx/3.1, dy/3.1), n2 = textureGrad(tNrm, vec3(u/13.7+.31,3.), dx/13.7, dy/13.7), n3 = textureGrad(tNrm, vec3(u/57.+.67,3.), dx/57., dy/57.);
    float f1 = smoothstep(90.,20.,dist);
    vec2 n = (n1.xy*2.-1.)*.8*f1 + (n2.xy*2.-1.) + (n3.xy*2.-1.)*.9;
    vec3 c1 = a1.rgb*a1.rgb, c2 = a2.rgb*a2.rgb, c3 = a3.rgb*a3.rgb;
    col += w * mix(c2, c1, .55*f1) * (.45 + 2.6*dot(c3,vec3(.333)));
    nn += w * (i==0? vec3(0.,n.y,n.x) : i==1? vec3(n.x,0.,n.y) : vec3(n.x,n.y,0.));
    h += w*(a1.a*.4 + a2.a*.6); r += w*n1.b; c += w*min(n2.a*n3.a*1.32,1.)*mix(1.,n1.a*1.15,f1);
  }
  // layered strata, dipping gently and warped
  float y = vW.y + dot(vW.xz, vec2(.11,-.07)) + 22.*(texture2D(tNoise, vW.xz/173.).x-.5) + 9.*(gMac.x-.5) + 3.*(gMac.y-.5);
  float bandA = texture2D(tNoise, vec2(y*.031, .13)).r, bandB = texture2D(tNoise, vec2(y*.13, .57)).g, e = texture2D(tNoise, vec2(y*.13+.01, .57)).g;
  float sb = .35 + .65*smoothstep(.35,.6,gMac.x*.5+gMac.w*.6);
  col *= mix(vec3(1.), mix(vec3(.74,.72,.72), vec3(1.2,1.14,1.05), smoothstep(.35,.65,bandA)) * mix(.8,1.16,smoothstep(.36,.62,bandB)), sb);
  nn.y += (e-bandB)*4.*(1.-b.y)*sb;
  s = Sur(col, h, normalize(N + nn*1.15), r, c);
}
float gAO = 1., gRough = .9; vec3 gN;
vec3 terrainSurface(){
  vec2 p = vW.xz; float far = smoothstep(1004.,1022.,max(abs(p.x),abs(p.y))), dist = length(vW - cameraPosition), h = vW.y;
  vec4 nn = textureLod(tN,(p+1024.)/2048.,0.), nf = textureLod(tNF,(p+4096.)/8192.,0.), nr = mix(nn, vec4(nf.xyz,0.), far);
  vec3 N = normalize(vec3(nr.x, sqrt(max(1.-dot(nr.xy,nr.xy),.0025)), nr.y)); float sky = nr.z, curv = nr.w;
  vec4 mk = far < 1. ? texture2D(tMask,(p+1024.)/2048.) : vec4(0.); mk *= 1.-far; float flow = mix(mk.a, nf.w, far);
  gDx = dFdx(p); gDy = dFdy(p);
  gMac = texture2D(tNoise, p/67.); vec4 m2 = texture2D(tNoise, p/311.+.3), m3 = texture2D(tNoise, p/1370.+.6); vec4 fine = texture2D(tNoise, p/9.7);
  float slope = 1.-N.y, jit = gMac.x-.5 + (fine.x-.5)*.5;

  gSide = smoothstep(.22,.34, slope + (fine.y-.5)*.12); { bool sx = abs(N.x) > abs(N.z)*(1.+(gMac.y-.5)*.5); vec3 X = dFdx(vW), Y = dFdy(vW); gSu = sx? vW.zy : vW.xy; gSx = sx? X.zy : X.xy; gSy = sx? Y.zy : Y.xy; }
  float forest = smoothstep(150.,-30., p.y + 260.*(m2.x-.5) + 140.*(gMac.x-.5)) * smoothstep(-2600.,-1500.,p.x);
  forest = max(forest, smoothstep(13.,30.,h + 16.*(m2.y-.5)));
  float high = smoothstep(185.,250., h + 95.*(m2.x-.5) + 70.*(m3.y-.5) - 170.*(1.-sky) - 105.*flow - 90.*smoothstep(.12,.3,slope));   // shola: grass on the open tops, forest in the folds

  float wRock = smoothstep(.31,.43, slope + jit*.16 + curv*.05 + (m2.y-.5)*.22 - .05*forest);
  float wLat = smoothstep(.10,.26, slope + jit*.25 + flow*.04 - forest*.13) * (1.-high*.8) * (1. - .72*forest*smoothstep(.25,.6,gMac.y*.6+m2.y*.4+.1));
  wLat = max(wLat, .62*smoothstep(.60,.76, gMac.y*.5 + fine.x*.35 + m2.x*.2) * (1.-forest*.5));
  wRock *= smoothstep(2.5,8.,h + 5.*(gMac.y-.5));
  Sur s; Lay L; float wLit = clamp(forest*(1.-high)*1.1 - .55*smoothstep(.45,.65,gMac.y*.6+fine.y*.4), 0., 1.) * (1.-.8*smoothstep(.14,.27,slope+jit*.1));
  float cano = smoothstep(260.,620.,dist);
  { // ground cover
    L = lay(0, 2.3); vec3 tint = mix(vec3(.82,.95,.7), vec3(1.35,1.18,.8), smoothstep(.3,.7,m2.y + (gMac.x-.5)*.6)); tint = mix(tint, mix(vec3(.8,.95,.6), vec3(1.05,1.02,.66), smoothstep(.35,.65,m2.y)), high);
    L.a *= tint * mix(.95,1.5,gMac.y) * mix(1., .62, forest*(1.-high)*smoothstep(.12,.28,slope)); s = Sur(L.a, L.h, normalize(N + vec3(L.n.x,0.,L.n.y)*.8), L.r, L.c);
    if (wLit > .01) { L = lay(1, 2.0); L.a *= mix(.75,1.2,gMac.x); over(s, L, wLit, N, .9); }
  }
  // the plains are a patchwork of paddies, stubble and tilled red earth
  float farm = (1.-forest)*(1.-far)*smoothstep(.05,.02,slope)*smoothstep(.40,.47,m2.x*.75+gMac.x*.25)*smoothstep(1.6,3.,h);
  if (farm > .01) { vec2 q = mat2(.94,.34,-.34,.94)*p + 3.*(gMac.xy-.5) + 26.*sin(p.yx/vec2(171.,143.)+vec2(1.3,.4)) + 11.*sin(p.yx/vec2(61.,73.)+vec2(.2,2.4)); float row = floor(q.y/31.), o = fract(sin(row*12.9898)*43758.5); q.x += o*60.; float wd = 34.+22.*fract(o*7.7), cl = floor(q.x/wd);
    vec2 f = vec2(fract(q.x/wd)*wd, fract(q.y/31.)*31.); f = min(f, vec2(wd,31.)-f); float ed = min(f.x,f.y), id = fract(sin(dot(vec2(cl,row),vec2(127.1,311.7)))*43758.5), aa = 1.+dist*.004;
    float in_ = smoothstep(.55, .55+aa, ed + (fine.x-.5)*.8), fq = dot(p,vec2(-.34,.94))*6.2832/.85 + gMac.y*2., fu = .5+.5*sin(fq); fu = mix(.5,fu,smoothstep(120.,30.,dist));
    vec3 tint = id<.3? vec3(1.05,1.45,.55) : id<.5? vec3(1.9,1.55,.85) : id<.68? vec3(.85,1.05,.6) : vec3(1.3,1.3,.75);
    s.a *= mix(vec3(1.), tint, in_*farm);
    if (id > .78) { L = lay(2, 2.9); L.a *= vec3(.62,.66,.68)*mix(.7,1.15,fu); L.n += vec2(-.34,.94)*cos(fq)*.3*smoothstep(120.,30.,dist); over(s, L, in_*farm*.85, N, .9); }
    s.a *= mix(1., .72, (1.-in_)*farm); }
  if (wLat > .01) { L = lay(2, 2.9); L.a *= mix(vec3(.62,.6,.6), vec3(1.1), m2.x) * mix(vec3(1.), vec3(.62,.72,.75), forest*.6); over(s, L, wLat, N, .9); }
  // river bank and bed
  float wetN = h + .5*jit; float wMud = mk.b * smoothstep(1.9,.5,wetN);
  if (wMud > .01) { L = lay(4, 3.3); over(s, L, wMud, N, .9); float wp = wMud*smoothstep(.42,.6,gMac.y*.6+m2.y*.4 + .2*smoothstep(.0,-.6,h)); L = lay(6, 2.6); over(s, L, wp, N, 1.); }
  if (wRock > .01) { Sur k; triRock(N, dist, k);
    float moss = smoothstep(.45,.75, N.y*.7 + gMac.y*.45) * (.35 + .5*forest); moss = max(moss, forest*smoothstep(.46,.66,gMac.y*.5+fine.y*.3+N.y*.25)); k.a = mix(k.a, vec3(.045,.062,.018)*(.6+.9*fine.x), moss*.55); k.a *= mix(.8, 1.3, gMac.x);
    float st = texture2D(tNoise, vec2(gSu.x/19., vW.y/260.)).y, st2 = texture2D(tNoise, vec2(gSu.x/71.+.3, vW.y/420.)).x;                // dark algae and rain streaks down the faces
    k.a *= mix(vec3(1.08), vec3(.34,.33,.33), smoothstep(.44,.66, st*.55+st2*.5)*smoothstep(.2,.4,slope)*.9);
    k.a *= mix(vec3(1.), vec3(.55,.5,.47), .7*smoothstep(.35,.8,flow + .35*fine.z*.6));                       // seepage streaks
    float x = wRock + (k.h-s.h)*4.*wRock*(1.-wRock), t = smoothstep(.28,.72,x);
    s.a = mix(s.a,k.a,t); s.h = mix(s.h,k.h,t); s.n = mix(s.n,k.n,t); s.r = mix(s.r,k.r,t); s.c = mix(s.c,k.c,t); }

  // ---- roads ----
  float road = 0.;
  if (far < 1.) {
    vec2 ru = (p+1024.)/2048.; vec4 rd = textureLod(tRoad, ru, 0.); vec2 px = vec2(1./2048.,0.);
    float td = rd.w + (fine.x-.5)*.9 + (gMac.x-.5)*1.0;                      // broken tar edge
    if (mk.r > .004) {
      vec2 g = vec2(textureLod(tRoad,ru+px.xy,0.).y - textureLod(tRoad,ru-px.xy,0.).y, textureLod(tRoad,ru+px.yx,0.).y - textureLod(tRoad,ru-px.yx,0.).y)*.5;
      g = dot(g,g) > .01 && dot(g,g) < 4. ? normalize(g) : vec2(0.);
      float x = rd.y + (gMac.x-.5)*.7, ax = abs(x), rut = exp(-pow((ax-.76)/.25,2.)), mid = smoothstep(.45,.1,ax);
      float w = clamp(mk.r*1.25 + (fine.x-.5)*.55, 0., 1.);
      L = lay(2, 2.4); L.a *= mix(1.,.72,rut) * mix(vec3(1.18,1.1,1.02), vec3(.85), gMac.y); L.n *= 1.-.55*rut;
      float dk = -2.*(ax-.76)/.0625*rut*sign(x)*.055; L.n += g*dk*1.6; L.c *= 1.-.25*rut;
      over(s, L, w, N, 1.);
      float gr = smoothstep(.62,.12,ax + (fine.x-.5)*1.1 + (fine.y-.5)*.6)*smoothstep(.42,.62,gMac.y*.6+fine.y*.2+m2.x*.25)*w; if (gr > .01) { L = lay(0, 1.7); L.a *= vec3(1.1,1.,.75); over(s, L, gr*.85, N, .8); }
      float pud = rut*w*smoothstep(.60,.70, m2.y*.55+gMac.y*.45 + .15*rut-.06); s.a *= 1.-.55*pud; s.r = mix(s.r, .16, smoothstep(.45,.8,pud)); s.n = normalize(mix(s.n, N, smoothstep(.4,.8,pud)*.85));
      road = max(road, w);
    }
    if (rd.w < 7.) {
      float dust = smoothstep(3.4,.2, rd.w + (gMac.x-.5)*2.5) ; L = lay(2, 2.6); L.a *= mix(.75,1.15,gMac.y); over(s, L, dust*.96, N, .8);   // red shoulder
      float t = smoothstep(.09,-.09, td - .28);
      if (t > 0.) {
        L = lay(5, .8); L.n *= .7; vec3 a = L.a; float ax = abs(rd.x), wheel = exp(-pow((abs(ax-1.65)-.72)/.38,2.));
        a *= mix(.82,1.28,gMac.x) * mix(1.12,.8,wheel*.7);
        float patchy = smoothstep(.66,.68,m2.y*.4+gMac.w*.35+fine.y*.12+.12); a = mix(a, a*.55, patchy);
        vec4 ck = texture2D(tNoise, p/3.1), ck2 = texture2D(tNoise, p/1.27+.4); float cr = smoothstep(.965,.995,ck.z)*smoothstep(.45,.62,gMac.y) + smoothstep(.03,.006,ck2.w)*smoothstep(.56,.68,gMac.x*.6+m2.x*.4);
        cr *= smoothstep(60.,18.,dist); a *= 1.-.72*min(cr,1.);
        float along = texture2D(tNoise, p/2.3+.2).x, line = smoothstep(.075,.055, ax + (fine.y-.5)*.012)*smoothstep(.40,.37,rd.z)*smoothstep(.62,.95, fine.x*.6+along*.45+L.h*.35+gMac.y*.25); a = mix(a, vec3(.42,.4,.35), line*.72);
        float eb = smoothstep(-1.7,.25, td + (fine.x-.5)*1.6 + (along-.5)*1.1); Lay du = lay(2, 1.9); vec3 lat = du.a*(.7+.5*fine.x)*vec3(.95,1.02,1.05);
        float dst = eb*.95 + .34*smoothstep(.5,.75,gMac.y)*(1.-wheel); float dc = smoothstep(.25,.75, dst + (du.h-L.h)*.8*step(.02,dst)); a = mix(a, lat, .93*dc); L.n = mix(L.n, du.n*.6, dc); L.r = mix(L.r, .92, dc); cr *= 1.-dc;
        float hole = smoothstep(.70,.73, gMac.y*.6+m2.y*.25+fine.x*.22)*(1.-smoothstep(1.,2.5,abs(rd.x))); a = mix(a, lat*.75, hole);
        vec3 n = normalize(N + vec3(L.n.x,0.,L.n.y)*.8*(1.-.4*wheel));
        s.a = mix(s.a,a,t); s.n = mix(s.n,n,t); s.r = mix(s.r, mix(L.r,.66,wheel*.6), t); s.c = mix(s.c, L.c*(1.-.5*min(cr,1.)), t); road = max(road,t);
      }
    }
  }

  // ---- distance: forest canopy on the ridges, clumps of trees over the plains ----
  if (cano > 0.) {
    float cov = max(forest*(1.-high), .8*smoothstep(.55,.64, m2.y*.55+gMac.x*.45)*(1.-high)) * smoothstep(.66,.44,slope + jit*.2 + (m2.y-.5)*.3) * (1.-road) * (1.-mk.b);
    float w = cano*cov;
    if (w > .01) { float s1 = 1./76.; mat2 R = mat2(.788,.616,-.616,.788);
      vec4 a = textureGrad(tAlb, vec3(p*s1,7.), gDx*s1, gDy*s1), n = textureGrad(tNrm, vec3(p*s1,7.), gDx*s1, gDy*s1), a2 = textureGrad(tAlb, vec3(R*p*s1*.53+.2,7.), R*gDx*s1*.53, R*gDy*s1*.53), nb = textureGrad(tNrm, vec3(R*p*s1*.53+.2,7.), R*gDx*s1*.53, R*gDy*s1*.53);
      vec3 c = mix(a.rgb*a.rgb, a2.rgb*a2.rgb, .45)*1.15; c *= mix(vec3(.75,.85,.8), vec3(1.35,1.15,.75), smoothstep(.3,.7,m2.x*.6+gMac.y*.4)); vec2 q = (n.xy*2.-1.) + transpose(R)*(nb.xy*2.-1.)*.8;
      s.a = mix(s.a,c,w); s.n = normalize(mix(s.n, normalize(N + vec3(q.x,0.,q.y)*1.1), w)); s.r = mix(s.r,.88,w); s.c = mix(s.c, min(n.a*nb.a*1.3,1.), w); }
  }
  // wet stone and soil at the waterline
  float wet = smoothstep(.55,.08, h + .25*jit) * max(mk.b, step(h,.2)); s.a *= mix(1.,.42,wet); s.r = mix(s.r, .22, wet*.85);
  s.a *= mix(.82,1.16,m3.x) * mix(.9,1.1,smoothstep(-.5,.5,curv));
  gAO = clamp(s.c,0.,1.) * mix(.35,1.,sky) * mix(1., smoothstep(-.9,.1,curv), .35); gN = normalize(s.n);
  // specular anti-aliasing: ease detail normals out where they fall below a pixel, and turn the lost detail into roughness
  float foot = max(length(gDx), length(gDy)); gN = normalize(mix(gN, N, .55*smoothstep(.6,5.,foot)));
  vec3 vx = dFdx(gN), vy = dFdy(gN); float var = min(.5*(dot(vx,vx)+dot(vy,vy)), .35);
  gRough = clamp(sqrt(clamp(s.r*s.r + var, 0., 1.)), .08, 1.); gRough = max(gRough, .85*smoothstep(120.,400.,dist));
  return s.a * mix(.72,1.,clamp(s.c,0.,1.));
}`;

export function createTerrainMaterials(uniforms) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    const rep = (k, a, b) => { if (!sh[k].includes(a)) throw new Error('terrain: shader hook missing ' + a); sh[k] = sh[k].replace(a, b); };
    rep('vertexShader', '#include <common>', '#include <common>\nvarying vec3 vW;' + VERT_PARS);
    rep('vertexShader', '#include <beginnormal_vertex>', `vec2 tW; vec3 tP = terrainPos(position.xz, modelMatrix, tW);
      vec2 tn = max(abs(tW.x),abs(tW.y)) < 1012. ? textureLod(tN,(tW+1024.)/2048.,0.).xy : textureLod(tNF,(tW+4096.)/8192.,0.).xy;
      vec3 objectNormal = vec3(tn.x, sqrt(max(1.-dot(tn,tn),.0025)), tn.y);`);
    rep('vertexShader', '#include <begin_vertex>', 'vec3 transformed = tP; vW = (modelMatrix*vec4(tP,1.)).xyz;');
    rep('fragmentShader', '#include <common>', '#include <common>' + FRAG_PARS);
    rep('fragmentShader', '#include <map_fragment>', 'diffuseColor.rgb = terrainSurface();');
    rep('fragmentShader', '#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;');
    rep('fragmentShader', '#include <normal_fragment_maps>', 'normal = normalize((viewMatrix*vec4(gN,0.)).xyz);');
    rep('fragmentShader', '#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO*gAO; reflectedLight.directSpecular *= mix(.3,1.,smoothstep(.55,.25,gRough)); reflectedLight.directDiffuse *= mix(.55,1.,smoothstep(0.,.6,gAO));`);
  };
  material.customProgramCacheKey = () => 'terrain';
  const depthMaterial = new THREE.MeshDepthMaterial({ side: THREE.FrontSide });
  depthMaterial.onBeforeCompile = sh => { Object.assign(sh.uniforms, uniforms); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VERT_PARS).replace('#include <begin_vertex>', 'vec2 tW; vec3 transformed = terrainPos(position.xz, modelMatrix, tW);'); };
  depthMaterial.customProgramCacheKey = () => 'terrain-depth';
  return { material, depthMaterial };
}
