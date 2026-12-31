// All settlement surfaces live in two GPU-baked texture arrays, so one material draws everything:
// albedo (sqrt encoded) + roughness, and normal.xy + cavity + metalness. Per-vertex data picks the layer.
import * as THREE from 'three';

const NAMES = ['PLASTER', 'LATERITE', 'TILE', 'PLANK', 'TIMBER', 'CONCRETE', 'TIN', 'THATCH', 'TARP', 'CLOTH', 'PAINT', 'SHUTTER', 'ASPHALT', 'DUST', 'REDOXIDE', 'STONE', 'PAVER', 'GOODS', 'GLASS', 'PLASTIC', 'STRAW', 'MUD', 'WATER', 'JUTE', 'BAMBOO', 'ASH', 'LEAF', 'STEEL', 'NOISE', 'JARS', 'PACKETS', 'BOLTS', 'MEDS', 'TOOLS', 'SCRUB'];
export const L = Object.fromEntries(NAMES.map((n, i) => [n, i])); L.SIGN = 40;
// metres covered by one repeat, and bump depth in metres
export const TILE_M = [3, 1.6, 1.32, 1.2, 1, 3, 1.2, 1.2, 2, .6, 1.5, 1, 3, 4, 2, 1.5, 1.2, 1.6, 2, 1, 1, 2, 4, .4, 1, 1, 1, 1, 4, 1.6, 1.6, 1.6, 1.6, 1.6, 3];
const BUMP = [.012, .03, .05, .014, .006, .01, .03, .035, .03, .005, .004, .022, .012, .03, .003, .03, .012, .03, .0008, .0015, .025, .05, .002, .006, .012, .03, .012, .001, .01, .03, .02, .025, .02, .02, .022];
export const NEUTRAL = new Set([L.PLASTER, L.TARP, L.CLOTH, L.PAINT, L.SHUTTER, L.PLASTIC]);

const NOISE = /* glsl */`
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float N(vec2 u,vec2 f,float s){ vec2 p=u*f,i=floor(p),w=p-i; vec2 k=w*w*w*(w*(w*6.-15.)+10.); float r[4];
  for(int a=0;a<4;a++){ vec2 o=vec2(a&1,a>>1); vec2 g=h2(mod(i+o,f)+s*17.3)*2.-1.; r[a]=dot(g,w-o); }
  return mix(mix(r[0],r[1],k.x),mix(r[2],r[3],k.x),k.y)*1.5; }
float N(vec2 u,float f,float s){ return N(u,vec2(f),s); }
float F(vec2 u,vec2 f,float s){ float a=.5,t=0.; for(int i=0;i<5;i++){ t+=a*N(u,f,s+float(i)); f*=2.; a*=.5; } return t; }
float F(vec2 u,float f,float s){ return F(u,vec2(f),s); }
vec3 W(vec2 u,vec2 f,float s){ vec2 p=u*f,i=floor(p),w=p-i; float d1=9.,d2=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y),c=mod(i+o,f)+s*13.7; vec2 q=o+h2(c)-w; float d=dot(q,q); if(d<d1){d2=d1;d1=d;id=h1(c+5.);} else if(d<d2)d2=d; }
  return vec3(sqrt(d1),sqrt(d2),id); }
vec3 W(vec2 u,float f,float s){ return W(u,vec2(f),s); }
float ss(float a,float b,float x){ return smoothstep(a,b,x); }
`;
const SURF = /* glsl */`
precision highp float; precision highp int;
layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; in vec2 vU; uniform int L;
${NOISE}
void main(){ vec2 u=vU; vec3 c=vec3(.5); float r=.8,h=.5,m=0.; float g=N(u,180.,3.);
if(L==0){ float a=F(u,3.,1.),p=ss(.24,.32,F(u,4.,2.)+.25*F(u,24.,9.)),cr=ss(.012,.0,abs(F(u+.03*vec2(F(u,8.,5.),F(u,8.,6.)),4.,7.)))*ss(.0,.25,F(u,3.,8.)); c=vec3(.80,.785,.75)*(1.+a*.14); p*=.0; c*=1.-cr*.45; h=.6-p*.35-cr*.4+.12*F(u,20.,3.)+g*.05; r=.9; }
else if(L==1){ vec2 q=u*vec2(4.,8.); float row=floor(q.y); q.x+=.5*mod(row,2.)+.08*h1(vec2(row,3.)); vec2 id=vec2(mod(floor(q.x),4.),row),f=fract(q); f+=vec2(F(u,20.,2.),F(u,20.,3.))*vec2(.035,.07); float e=min(min(f.x,1.-f.x)*2.,min(f.y,1.-f.y)),j=ss(.035,.09,e); float k=h1(id+3.); vec3 w=W(u,vec2(44.),1.),w2=W(u,vec2(90.),2.); float pit=ss(.42,.12,w.x)*step(.45,w.z)+.6*ss(.4,.1,w2.x)*step(.5,w2.z);
  c=mix(vec3(.44,.175,.085),vec3(.58,.29,.15),k)*(1.+.35*F(u,12.,5.)); c=mix(c,vec3(.62,.40,.2),.4*ss(.1,.4,F(u,30.,6.))); c*=1.-.5*pit; c=mix(vec3(.40,.31,.24)*(1.+.3*g),c,j); h=j*(.62+.2*k)+.1*F(u,24.,7.)-pit*.3*j; r=.93; }
else if(L==2){ vec2 q=u*vec2(6.,4.),id=floor(q),f=fract(q); float k=h1(id+7.),k2=h1(id+19.); float x=f.x, y=f.y; float rib=exp(-pow((x<.5?x:x-1.)/.085,2.)),mid=.62*exp(-pow((x-.5)/.10,2.)); float ch=1.-max(rib,mid); float lip=ss(.0,.05,y);
  h=.18+.55*max(rib,mid)+.25*(1.-y)*lip*(.8+.4*k); h*=mix(.35,1.,lip); h+=.03*F(u,40.,2.); c=mix(vec3(.40,.135,.07),vec3(.60,.27,.155),k)*(1.+.3*F(u,10.,3.)); c=mix(c,vec3(.33,.16,.11),step(.8,k2)*.7);
  float mil=ss(-.05,.3,F(u,5.,4.)+.3*(ch-.5)+.2*(k2-.5)); c=mix(c,vec3(.115,.09,.07),mil*.72); float moss=ss(.12,.32,F(u,7.,8.)+.25*(ch-.6)+.12*(.5-y)); c=mix(c,vec3(.13,.145,.045),moss*.55); vec3 w=W(u,34.,3.); c=mix(c,vec3(.55,.52,.42),ss(.26,.1,w.x)*step(.86,w.z)*.6); c*=mix(.35,1.,ss(.0,.07,y))*(.72+.28*ss(0.,.5,h)); r=.86; }
else if(L==3){ float n=u.x*8.,id=floor(n),f=fract(n),k=h1(vec2(id,4.)); float gr=F(u+vec2(0,k),vec2(64.,4.),2.),kn=W(u+vec2(0,k),vec2(8.,3.),3.).x; float e=ss(.0,.06,min(f,1.-f)); c=mix(vec3(.23,.14,.085),vec3(.36,.26,.18),k)*(1.+.7*gr); c=mix(c,vec3(.36,.33,.29),.45*ss(-.1,.3,F(u,vec2(6.,3.),6.))); c*=1.-.5*ss(.16,.05,kn); c*=mix(.18,1.,e); h=e*(.6+.25*k)+.25*gr; r=.84; }
else if(L==4){ float gr=F(u+.02*F(u,4.,5.),vec2(40.,3.),2.); c=mix(vec3(.38,.30,.25),vec3(.72,.62,.54),.5+gr); c*=1.+.2*g; h=.5+gr*.4; r=.52+.25*gr; }
else if(L==5){ float a=F(u,3.,1.),b=F(u,24.,2.); vec3 w=W(u,70.,1.); float pit=ss(.2,.05,w.x)*step(.8,w.z); float ln=ss(.004,.0,abs(fract(u.y*3.)-.5)*.33); c=vec3(.43,.42,.395)*(1.+.28*a+.2*b); c=mix(c,vec3(.24,.23,.21),ss(.05,.4,F(u,vec2(14.,2.),5.))*.45); c*=1.-.35*pit-.2*ln; h=.5+.25*b-.4*pit-.2*ln+.05*g; r=.88; }
else if(L==6){ float w=cos(u.x*6.2832*16.); float ru=ss(-.02,.22,F(u,vec2(5.,3.),2.)+.25*F(u,20.,4.)); vec3 z=vec3(.50,.52,.53)*(1.+.12*F(u,9.,3.)); vec3 q=mix(vec3(.17,.065,.03),vec3(.36,.16,.07),.5+F(u,16.,5.)); c=mix(z,q,ru); c*=.86+.14*w; h=.5+.42*w+.05*ru*g; r=mix(.42,.92,ru); m=.85*(1.-ru); }
else if(L==7){ float rows=6.,n=u.y*rows,id=floor(n),f=fract(n); float jag=.35*N(u,vec2(48.,6.),3.); float st=F(u+vec2(id*.137,0.),vec2(80.,3.),2.); float sh=ss(0.,.22,f+jag*.5); c=mix(vec3(.19,.145,.09),vec3(.50,.40,.27),.5+.9*st)*mix(.35,1.,sh); c=mix(c,vec3(.20,.19,.17),.5*ss(0.,.3,F(u,4.,9.))); h=.35*(1.-f)*sh+.35+.4*st; r=.95; }
else if(L==8){ float a=F(u,3.,1.),rg=1.-abs(F(u+.05*a,vec2(5.,3.),4.))*2.4; rg=pow(max(rg,0.),3.); float we=sin(u.x*6.2832*150.)*sin(u.y*6.2832*150.); c=vec3(.80)*(1.+.1*a-.10*rg)*(1.+.05*we); c=mix(c,vec3(.42,.30,.2),.35*ss(.05,.4,F(u,4.,8.))); h=.4+.5*rg*.6+.2*a+.01*we; r=.5+.2*ss(.0,.4,a); }
else if(L==9){ float we=sin(u.x*6.2832*90.)*sin(u.y*6.2832*90.),a=F(u,vec2(6.,2.),1.); c=vec3(.80)*(1.+.1*we+.12*a); h=.5+.3*a+.1*we; r=.95; }
else if(L==10){ float ch=ss(.30,.35,F(u,7.,2.)+.35*F(u,28.,5.)),rr=ss(.12,.34,F(u,7.,2.)+.35*F(u,28.,5.)); c=vec3(.80)*(1.+.08*F(u,4.,1.)); c=mix(c,c*vec3(.72,.55,.42),(rr-ch)*.6); c=mix(c,mix(vec3(.16,.065,.03),vec3(.30,.13,.06),.5+F(u,30.,6.)),ch); h=.7-.4*ch+.03*F(u,60.,7.); r=mix(.5+.15*F(u,6.,3.),.93,ch); }
else if(L==11){ float f=fract(u.y*12.),p=sin(f*3.1416); float ch=ss(.27,.34,F(u,vec2(8.,12.),2.)+.3*F(u,30.,5.)); c=vec3(.78)*(1.+.1*F(u,3.,1.)); c*=.55+.45*ss(0.,.25,f); c=mix(c,c*vec3(.55,.45,.36),.5*ss(0.,.4,F(u,vec2(20.,2.),7.))); c=mix(c,vec3(.25,.11,.05),ch*.8); h=pow(p,.6); r=.55+.3*ch; m=.0; }
else if(L==12){ vec3 w=W(u,110.,1.),w2=W(u,60.,2.); float a=F(u,3.,1.); float cr=ss(.014,0.,abs(F(u+.02*F(u,12.,4.),5.,6.)))*ss(-.05,.2,F(u,2.,7.)); c=mix(vec3(.085,.083,.082),vec3(.17,.165,.155),w.z*.7+.3*w2.z)*(1.+.35*a); c=mix(c,vec3(.23,.17,.115),.42*ss(-.05,.4,F(u,4.,8.))); c*=1.-.6*cr; h=.6-.5*w.x-cr*.6; r=.86-.12*ss(.1,.4,a); }
else if(L==13){ float a=F(u,4.,1.),b=F(u,30.,2.); vec3 w=W(u,46.,3.),w2=W(u,90.,4.); float pb=ss(.34,.2,w.x)*step(.72,w.z)+.6*ss(.36,.2,w2.x)*step(.6,w2.z); c=mix(vec3(.235,.105,.052),vec3(.35,.185,.105),.5+a)*(1.+.3*b); c=mix(c,mix(vec3(.22,.14,.10),vec3(.38,.29,.22),w.z),pb*.7); h=.4+.35*a+.2*b+.4*pb; r=.94; }
else if(L==14){ float a=F(u,3.,1.); c=mix(vec3(.26,.055,.035),vec3(.38,.11,.075),.5+a); c=mix(c,vec3(.36,.29,.24),.35*ss(.05,.4,F(u,6.,4.))); h=.5+.1*a; r=.34+.35*ss(-.1,.35,F(u,5.,5.)); }
else if(L==15){ float a=F(u,4.,1.),b=F(u,20.,2.); vec3 w=W(u,80.,3.); c=mix(vec3(.24,.235,.225),vec3(.44,.42,.39),w.z)*(1.+.4*a); c=mix(c,vec3(.17,.18,.11),.6*ss(.05,.3,F(u,6.,5.))); c=mix(c,vec3(.5,.5,.44),.4*ss(.25,.4,F(u,9.,6.))); h=.5+.4*a+.3*b; r=.88; }
else if(L==16){ vec2 q=u*vec2(4.,6.); float row=floor(q.y); q.x+=.5*mod(row,2.); vec2 id=vec2(mod(floor(q.x),4.),row),f=fract(q); float e=min(min(f.x,1.-f.x)*1.5,min(f.y,1.-f.y)),j=ss(.02,.07,e),k=h1(id+2.); c=mix(vec3(.36,.33,.29),vec3(.45,.37,.31),k)*(1.+.3*F(u,14.,2.)); c=mix(vec3(.16,.13,.09),c,j); c=mix(c,vec3(.33,.24,.16),.4*ss(-.05,.3,F(u,4.,4.))); h=j*(.6+.3*k)+.1*F(u,30.,5.); r=.9; }
else if(L==17){ float row=floor(u.y*4.),f=fract(u.y*4.),nx=8.+4.*floor(h1(vec2(row,1.))*3.),q=u.x*nx,id=floor(q),x=fract(q); vec2 K=vec2(id,row); float k=h1(K+1.),k2=h1(K+9.),top=.5+.4*h1(K+4.); float it=step(.07,f)*step(f,top)*ss(.02,.08,min(x,1.-x)); vec3 hue=k<.22?vec3(.72,.10,.06):k<.38?vec3(.85,.52,.08):k<.5?vec3(.10,.24,.50):k<.6?vec3(.12,.36,.16):k<.8?vec3(.78,.72,.60):vec3(.42,.24,.12); hue=mix(hue,vec3(.8,.75,.65),.3*k2); float band=step(.35,f/top)*step(f/top,.6); c=mix(vec3(.05,.035,.025),hue*(.5+.4*k2),it); c=mix(c,vec3(.75,.72,.6),it*band*.7*step(.4,k2)); if(f<.07)c=vec3(.22,.15,.09); c*=mix(.45,1.,ss(1.,.75,f)); h=.2+.6*it+.8*step(f,.07); r=.55; }
else if(L==18){ float a=F(u,3.,1.); c=vec3(.030,.038,.040)*(1.+a); c=mix(c,vec3(.14,.12,.10),.25*ss(.0,.4,F(u,5.,3.))); h=.5+.3*F(u,2.,5.); r=.07+.22*ss(-.05,.4,a); }
else if(L==19){ c=vec3(.80)*(1.+.06*F(u,6.,1.)); h=.5+.2*F(u,20.,2.); r=.42+.2*F(u,8.,3.); }
else if(L==20){ float t=0.; for(int i=0;i<3;i++){ vec2 q=i==0?u:(i==1?vec2(u.x+u.y,u.y-u.x):vec2(u.x-u.y,u.x+u.y)); t=max(t,N(q,vec2(60.,4.),float(i))*.9+.5*N(q,vec2(100.,6.),float(i)+5.)); } c=mix(vec3(.22,.15,.055),vec3(.66,.52,.26),ss(-.05,.6,t)); c*=1.+.3*F(u,4.,3.); h=t; r=.93; }
else if(L==21){ float a=F(u,4.,1.),b=F(u,18.,2.); c=mix(vec3(.115,.068,.036),vec3(.25,.155,.09),.5+a+.4*b); c=mix(c,vec3(.10,.14,.035),.75*ss(.06,.25,F(u,8.,4.))); h=.5+.5*a+.3*b; r=.62+.3*ss(-.1,.3,a); }
else if(L==22){ float a=F(u,3.,1.); c=mix(vec3(.060,.045,.026),vec3(.105,.078,.045),.5+a); vec3 w=W(u,60.,1.); c=mix(c,vec3(.12,.17,.04),ss(.3,.2,w.x)*step(.8,w.z)*ss(.05,.25,F(u,4.,5.))); h=.5+.3*F(u,7.,3.); r=.045; }
else if(L==23){ vec2 q=u*vec2(48.,48.); float a=abs(sin(q.x*3.1416)),b=abs(sin(q.y*3.1416)),ck=mod(floor(q.x)+floor(q.y),2.),we=mix(a,b,ck); c=vec3(.30,.215,.125)*(.45+.65*we)*(1.+.3*F(u,8.,2.)); h=we; r=.96; }
else if(L==24){ float n=abs(fract(u.y*3.)-.5); float nd=ss(.035,.0,n); float gr=F(u,vec2(50.,3.),2.); c=mix(vec3(.36,.27,.12),vec3(.52,.42,.22),.5+F(u,3.,3.))*(1.+.3*gr); c*=1.-.45*nd; c=mix(c,vec3(.19,.17,.13),.5*ss(0.,.35,F(u,vec2(8.,5.),6.))); h=.4+.6*nd+.15*gr; r=.6; }
else if(L==25){ vec3 w=W(u,14.,1.); float cr=ss(.0,.12,w.y-w.x); float a=F(u,5.,2.); c=mix(vec3(.018),vec3(.05,.045,.04),w.z)*cr; c=mix(c,vec3(.34,.32,.30),ss(.0,.3,a)*.8); h=cr*.7+a*.3; r=.95; }
else if(L==26){ vec3 w=W(u,26.,1.); float v=ss(.0,.1,w.y-w.x); c=mix(vec3(.035,.08,.015),vec3(.12,.21,.045),w.z)*(.5+.5*v)*(1.+.3*F(u,5.,2.)); h=v*.5+w.z*.5; r=.55; }
else if(L==27){ vec3 w=W(u,22.,1.); c=vec3(.52,.53,.54)*(.85+.3*w.z)*(1.+.15*F(u,4.,3.)); float ru=ss(.15,.35,F(u,6.,5.)); c=mix(c,vec3(.27,.13,.065),ru*.8); r=.42+.15*w.z+.4*ru; m=.9*(1.-ru); }
else if(L>28&&L<34){ float ry=u.y*4.,row=floor(ry),f=fract(ry); c=vec3(.05,.034,.024); h=.1; r=.7;
  #define PAL(k) (k<.2?vec3(.55,.05,.03):k<.36?vec3(.72,.38,.05):k<.5?vec3(.06,.20,.08):k<.63?vec3(.05,.14,.36):k<.8?vec3(.66,.58,.42):k<.9?vec3(.34,.07,.20):vec3(.72,.60,.12))
  if(L==29){ float q=u.x*10.,id=floor(q),x=(fract(q)-.5)*2.; vec2 K=vec2(id,row); float k=h1(K+3.),k2=h1(K+11.),k3=h1(K+23.); vec3 w=W(u,vec2(110.),4.);
    if(k<.5){ float t=.66+.14*k2,b=(f-.07)/(t-.07),wd=.84*(1.-.3*ss(.72,.84,b)); if(b>0.&&b<1.&&abs(x)<wd){ float s=sqrt(1.-pow(x/wd,2.)); vec3 fl=k3<.25?vec3(.52,.26,.08):k3<.45?vec3(.66,.48,.26):k3<.6?vec3(.40,.07,.03):k3<.8?vec3(.70,.60,.34):vec3(.24,.12,.05); c=fl*(.45+.8*w.z)*mix(.5,1.,ss(.0,.3,w.y-w.x)); c=mix(c,vec3(.34,.36,.33),ss(.60,.64,b)*.75); if(b>.83)c=PAL(k2)*1.1; c*=.35+.65*s; c+=.22*ss(.09,.0,abs(x/wd+.45))*step(b,.8); h=.25+.6*s; r=.25; } }
    else if(k<.8){ float t=.44+.3*k2,b=(f-.07)/(t-.07); if(b>0.&&b<1.&&abs(x)<.78){ float s=sqrt(1.-pow(x/.78,2.)); c=PAL(k3); float bd=step(.3,b)*step(b,.62); c=mix(c,vec3(.74,.68,.52),bd); c=mix(c,PAL(k2)*.6,bd*step(.42,b)*step(b,.5)*step(abs(x),.45)); if(b<.07||b>.93)c=vec3(.5,.5,.48); c*=.35+.65*s; h=.25+.6*s; r=.35; } }
    else { float q2=u.x*20.,x2=(fract(q2)-.5)*2.; float k4=h1(vec2(floor(q2),row+31.)); float b=(f-.07)/.72,wd=mix(.62,.2,ss(.55,.72,b)); if(b>0.&&b<1.&&abs(x2)<wd){ float s=sqrt(1.-pow(x2/wd,2.)); c=k4<.4?vec3(.12,.045,.02):k4<.7?vec3(.42,.17,.03):vec3(.05,.16,.06); if(b>.2&&b<.45)c=PAL(k3)*.9; if(b>.92)c=vec3(.6,.1,.05); c*=.4+.6*s; c+=.2*ss(.12,.0,abs(x2/wd+.4)); h=.25+.5*s; r=.2; } } }
  else if(L==30){ bool hang=mod(row,2.)>.5; if(hang){ vec2 g=vec2(u.x*22.,f*4.6),id=floor(g),p=fract(g); vec2 K=vec2(id.x,row); float k=h1(K+5.); float in1=ss(.06,.12,min(p.x,1.-p.x))*ss(.04,.09,min(p.y,1.-p.y)); if(f>.09){ vec3 a=PAL(k); a=mix(a,mix(vec3(.75,.7,.5),PAL(h1(K+9.)),.4),step(length((p-.5)*vec2(1.,.8)),.27)); c=mix(c,a*(.75+.25*p.y),in1); h=.2+.4*in1; r=.3; } }
    else { float q=u.x*13.,id=floor(q),x=(fract(q)-.5)*2.; vec2 K=vec2(id,row); float k=h1(K+2.),t=.5+.36*h1(K+8.),b=(f-.07)/(t-.07); if(b>0.&&b<1.&&abs(x)<.9){ float e=ss(1.,.7,abs(x)/.9)*ss(0.,.12,b)*ss(1.,.9,b); c=PAL(k); c=mix(c,PAL(h1(K+6.)),step(.62,b)); c=mix(c,vec3(.72,.66,.5),step(abs(b-.42),.13)*step(abs(x),.6)); c*=.55+.45*e; c+=.10*ss(.25,.4,F(u,24.,6.)); h=.2+.55*e; r=.28; } } }
  else if(L==31){ float n=mod(row,2.)>.5?5.:16.; float q=u.x*n,id=floor(q),x=fract(q); vec2 K=vec2(id,row); if(n<6.){ float st=9.,g=(f-.07)/.1,lay=floor(g),p=fract(g); float k=h1(vec2(id*7.+lay,row+4.)); if(f>.07&&lay<7.+2.*h1(K)&&x>.05&&x<.95){ float s=sin(p*3.1416); c=PAL(k)*(.8+.3*h1(vec2(lay,id))); c=mix(c,vec3(.7,.6,.4),step(.9,fract(x*9.))*step(.6,h1(vec2(lay,id+9.)))*.5); c*=.35+.65*pow(s,.5); h=.3+.5*s; r=.92; } }
    else { float k=h1(K+7.),t=.8+.14*h1(K+1.),s=sqrt(max(0.,1.-pow(x*2.-1.,2.))); if(f>.07&&f<t){ c=PAL(k); float m=h1(K+15.); if(m>.5)c=mix(c,PAL(h1(K+3.)),step(.6,fract((f*8.+x*(m>.75?2.:0.))))*.6); c*=.3+.7*s; h=.2+.6*s; r=.92; } } }
  else if(L==32){ float q=u.x*16.,id=floor(q),x=fract(q); vec2 K=vec2(id,row); float nn=2.+floor(h1(K+2.)*3.),t=(f-.07)/.68,lv=floor(t*nn),p=fract(t*nn); float k=h1(vec2(id*3.+lv,row+6.)); if(t>0.&&t<.85+.3*h1(K+4.)&&t<1.&&x>.06&&x<.94){ float e=ss(.0,.07,min(p,1.-p)); c=k<.68?vec3(.70,.69,.63):k<.84?vec3(.26,.40,.50):vec3(.60,.42,.22); c=mix(c,PAL(h1(vec2(id+lv*5.,row))),step(p,.36)*step(.12,p)); c*=.5+.5*e; h=.3+.4*e; r=.5; } }
  else { if(mod(row,2.)<.5){ float q=u.x*8.,id=floor(q),x=(fract(q)-.5)*2.; vec2 K=vec2(id,row); float t=.5+.3*h1(K+1.),b=(f-.07)/(t-.07); if(b>0.&&b<1.&&abs(x)<.82){ float s=sqrt(1.-pow(x/.82,2.)); c=mix(vec3(.62,.60,.54),PAL(h1(K+5.)),step(.2,b)*step(b,.75)); c*=.35+.65*s; h=.2+.6*s; r=.35; } } else { c=vec3(.20,.13,.08)*(1.+.3*F(u,vec2(6.,40.),2.)); float q=u.x*9.,id=floor(q); vec2 p=vec2(fract(q)-.5,(f-.5)*2.25); vec2 K=vec2(id,row); float k=h1(K+8.); float d=length(p),m=0.; vec3 a=PAL(h1(K+3.)); if(k<.45){ m=ss(.42,.38,d)*ss(.2,.24,d); a*=.6+.5*sin(d*90.)*.5+.2; } else if(k<.75){ m=ss(.07,.05,abs(p.x))*step(-.7,p.y)*step(p.y,.55); float hd=ss(.3,.27,abs(p.x))*step(.45,p.y)*step(p.y,.7); a=mix(vec3(.45,.26,.12),vec3(.3,.31,.32),hd); m=max(m,hd); } else { m=ss(.3,.27,abs(p.x))*step(-.6,p.y)*step(p.y,.6); a=mix(a,vec3(.7,.66,.5),step(p.y,.0)); } c=mix(c,a,m); h=.2+.4*m; r=.55; } }
  if(f<.07){ c=vec3(.24,.16,.10); h=.8; r=.7; } else c*=mix(.4,1.,ss(1.,.72,f)); }
else if(L==34){ float a=F(u,5.,1.),b=max(N(u,vec2(150.,60.),2.),max(N(u,vec2(60.,150.),3.),N(u,vec2(110.),4.))); c=mix(vec3(.055,.075,.02),vec3(.17,.205,.06),ss(.05,.7,b)); c=mix(c,vec3(.24,.21,.09),.5*ss(.1,.35,F(u,7.,6.))); c=mix(c,vec3(.20,.12,.07),.7*ss(.16,.34,a)); h=b*.8+.2; r=.9; }
else { c=vec3(.5+.8*F(u,4.,1.),.5+.8*F(u,8.,2.),.5+.8*F(u,16.,3.)); c*=c; r=1.-W(u,12.,4.).x; }
oA=vec4(sqrt(clamp(c,0.,1.)),clamp(r,.03,1.)); oB=vec4(clamp(h,0.,1.),m,0.,1.); }`;
const PACK = /* glsl */`
precision highp float; precision highp int; out vec4 o; in vec2 vU; uniform int uPass; uniform sampler2D tA,tB; uniform float uS;
float H(ivec2 p){ return texelFetch(tB,p&ivec2(511),0).r; }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); if(uPass==0){ o=texelFetch(tA,p,0); return; }
 float dx=(H(p+ivec2(1,0))-H(p-ivec2(1,0)))*.5+(H(p+ivec2(1,1))-H(p-ivec2(1,-1))+H(p+ivec2(1,-1))-H(p-ivec2(1,1)))*.25,dy=(H(p+ivec2(0,1))-H(p-ivec2(0,1)))*.5+(H(p+ivec2(1,1))-H(p-ivec2(-1,1))+H(p+ivec2(-1,1))-H(p-ivec2(1,1)))*.25;
 vec3 n=normalize(vec3(-vec2(dx,dy)*uS*.5,1.)); float a=0.; for(int i=0;i<12;i++){ float t=float(i)*2.4; a+=H(p+ivec2(vec2(cos(t),sin(t))*(2.+float(i)*1.3))); }
 float cav=clamp(1.+(H(p)-a/12.)*1.6,.25,1.); o=vec4(n.xy*.5+.5,cav,texelFetch(tB,p,0).g); }`;

export function bakeSurfaces(renderer) {
  const S = 512, n = NAMES.length, prev = renderer.getRenderTarget(), pm = renderer.xr.enabled;
  const mk = () => { const t = new THREE.WebGLArrayRenderTarget(S, S, n, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 }); t.texture.generateMipmaps = false; return t; };
  const A = mk(), B = mk();
  const tmp = new THREE.WebGLRenderTarget(S, S, { count: 2, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); tmp.textures[1].type = THREE.HalfFloatType;
  const vs = 'out vec2 vU; void main(){ vU=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
  const mat = (fs, uniforms) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'in vec3 position;' + vs, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });
  const m1 = mat(SURF, { L: { value: 0 } }), m2 = mat(PACK, { uPass: { value: 0 }, tA: { value: tmp.textures[0] }, tB: { value: tmp.textures[1] }, uS: { value: 1 } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mesh = new THREE.Mesh(g, m1); mesh.frustumCulled = false; const cam = new THREE.Camera(), sc = new THREE.Scene(); sc.add(mesh);
  const auto = renderer.autoClear, sh = renderer.shadowMap.autoUpdate; renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
  for (let i = 0; i < n; i++) {
    m1.uniforms.L.value = i; mesh.material = m1; renderer.setRenderTarget(tmp); renderer.render(sc, cam);
    m2.uniforms.uS.value = BUMP[i] / TILE_M[i] * S; mesh.material = m2;
    if (i === n - 1) A.texture.generateMipmaps = B.texture.generateMipmaps = true;
    m2.uniforms.uPass.value = 0; renderer.setRenderTarget(A, i); renderer.render(sc, cam);
    m2.uniforms.uPass.value = 1; renderer.setRenderTarget(B, i); renderer.render(sc, cam);
  }
  renderer.setRenderTarget(prev); renderer.autoClear = auto; renderer.shadowMap.autoUpdate = sh;
  tmp.dispose(); m1.dispose(); m2.dispose(); g.dispose();
  return { albedo: A.texture, normal: B.texture, targets: [A, B] };
}

export function createMaterials(surf, signTex) {
  const uniforms = { uAlb: { value: surf.albedo }, uNrm: { value: surf.normal }, uSign: { value: signTex }, uNight: { value: 0 }, uT: { value: 0 } };
  const make = (decal) => {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
    if (decal) { m.transparent = true; m.depthWrite = false; }
    m.polygonOffset = !!decal; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 aD; attribute vec4 aC; attribute vec2 aUv; varying vec4 vC; varying vec4 vD; varying vec2 vQ; varying vec3 vWP; varying vec3 vWN;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        vC=vec4(aC.rgb*aC.rgb,aC.a); vD=aD; vQ=aUv; vWP=(modelMatrix*vec4(position,1.)).xyz; vWN=mat3(modelMatrix)*normal;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        precision highp sampler2DArray; uniform sampler2DArray uAlb,uNrm; uniform sampler2D uSign; uniform float uNight,uT; varying vec4 vC; varying vec4 vD; varying vec2 vQ; varying vec3 vWP; varying vec3 vWN;
        float gRough,gMetal,gAO; vec3 gN,gE;`)
        .replace('#include <map_fragment>', /* glsl */`{
          float ly=floor(vD.x+.5); bool sg=ly>39.5; vec4 S=texture(uSign,vQ); vec4 A=texture(uAlb,vec3(vQ,sg?19.:ly)); vec4 B=texture(uNrm,vec3(vQ,sg?19.:ly)); A.rgb*=A.rgb;
          vec3 wn=normalize(vWN); vec2 tg=normalize(vec2(-wn.z,wn.x)+1e-4); vec2 p=abs(wn.y)>.7?vWP.xz:vec2(dot(vWP.xz,tg),vWP.y);
          vec4 n1=texture(uAlb,vec3(p*.021+.37,28.)),n2=texture(uAlb,vec3(p*.13,28.)),n3=texture(uAlb,vec3(p*.9,28.)),n4=texture(uAlb,vec3(p.yx*3.7,28.));
          vec3 col=(sg?S.rgb:A.rgb)*vC.rgb; float h=vD.y,w=vD.z; gRough=sg?(w>.6?.9:.55):A.a; gMetal=B.a; gAO=B.b; gN=vec3(B.xy*2.-1.,0.); if(sg)gN*=.3;
          col*=.80+.40*mix(.5,n3.b,.55)*mix(.5,n2.g,.8)*4.*.5; if(!sg)col*=.80+.4*n4.b;
          if(w>0.){
            float side=1.-smoothstep(.5,.8,abs(wn.y));
            if(ly<.5||(sg&&w>.6)){ float q=n2.r*.45+n1.b*.3+n3.r*.17+(1.-smoothstep(.0,2.2,h))*.08; float pe=smoothstep(.565,.585,q),ed=smoothstep(.545,.565,q)-pe; col=mix(col,vec3(.36,.335,.295)*(.75+.5*n3.g),pe*w); col*=1.-ed*.35*w; }
            float st=texture(uAlb,vec3(p.x*.23+n1.r*.05,p.y*.02+.2,28.)).g*.68+texture(uAlb,vec3(p.x*.9,p.y*.035,28.)).r*.32;
            float strk=smoothstep(.50,.72,st)*smoothstep(.36,.62,n1.g*.6+n2.r*.4)*side; col*=mix(vec3(1.),vec3(.34,.33,.29),strk*w*.85);
            float mold=smoothstep(.55,.8,n2.g*.55+n1.r*.55)*w; col=mix(col,col*vec3(.45,.46,.38),mold*.6);
            float sp=smoothstep(.75,.0,h+(n2.r-.5)*1.1+(n3.g-.5)*.35)*side; col=mix(col,col*vec3(.50,.33,.21)+vec3(.045,.02,.008),sp*w*.85);
            float mo=smoothstep(.62,.0,h+(n2.g-.5)*1.9)*smoothstep(.42,.6,n3.r*.5+n2.b*.5); col=mix(col,vec3(.045,.065,.018)*(.6+n3.b),mo*w*.8*mix(.6,1.,side));
            float top=smoothstep(.75,.95,wn.y)*smoothstep(.4,.7,n2.r); col=mix(col,vec3(.10,.10,.05)*(.6+.8*n3.g),top*w*.6); gRough=mix(gRough,.95,max(mo,sp)*w);
          }
          gRough=clamp(gRough+(n3.g-.5)*.16,.04,1.);
          float e=vD.w; gE=vC.rgb*(sg?S.rgb:(ly>17.5&&ly<19.5?vec3(1.):A.rgb*1.3))*(e>0.?e*6.*uNight:-e*6.);
          if(ly>21.5&&ly<22.5){ float fd=smoothstep(12.,60.,length(vViewPosition)); vec3 gp=vec3(.085,.155,.028)*(.62+.45*n3.g+.45*n2.r); col=mix(col,gp,fd*.92); gRough=mix(gRough,.9,fd); }
          diffuseColor.rgb=col;
          ${decal ? 'float al=vC.a; if(vD.z>0.){ float sk=texture(uAlb,vec3(p.x*.55,p.y*.03,28.)).g*.55+texture(uAlb,vec3(p.x*1.7,p.y*.06+.3,28.)).r*.25+n2.g*.35; al*=smoothstep(.36,.72,sk+al*.14)*.8; } else al=smoothstep(.0,.35,al-(n2.r*.5+n3.g*.5)*(1.-al)*.9); diffuseColor.a=al; gAO=1.;' : 'gAO*=vC.a;'}
        }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gMetal;')
        .replace('#include <normal_fragment_maps>', /* glsl */`{ vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition); vec2 s0=dFdx(vQ),s1=dFdy(vQ); vec3 q1p=cross(q1,normal),q0p=cross(normal,q0); vec3 T=q1p*s0.x+q0p*s1.x,Bt=q1p*s0.y+q0p*s1.y; float dt=max(dot(T,T),dot(Bt,Bt)); float sc=dt<=0.?0.:inversesqrt(dt); vec2 k=gN.xy; normal=normalize(T*sc*k.x+Bt*sc*k.y+normal*sqrt(max(.05,1.-dot(k,k)))); }`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE;')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=gAO; reflectedLight.indirectSpecular*=gAO*mix(gAO,1.,.3); reflectedLight.directDiffuse*=mix(1.,gAO,.35);');
    };
    m.customProgramCacheKey = () => 'settle' + (decal ? 'D' : 'S');
    return m;
  };
  return { solid: make(false), decal: make(true), uniforms };
}
