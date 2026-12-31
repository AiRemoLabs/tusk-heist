// Ground cover in tiles round the camera: single blades and fallen leaves close by, grass cards further out.
// Blades are placed in the vertex shader from the terrain height map, so only tile origins are uploaded. Layer 1.
import * as THREE from 'three';
import { PLACES, WORLD_SIZE } from '../core/layout.js';
import { inject } from './plants/materials.js';
import { CELLS } from './plants/atlas.js';
import { mulberry, clamp, smooth, lerp, GLSL_NOISE } from './plants/shared.js';

const HALF = WORLD_SIZE / 2, T = 8;

export function createGrass(ctx, { atlas, grove, jungle, pads, H, coverAt, vnoise, object, q }) {
  const { terrain } = ctx, r = mulberry(99), K = q === 'low' ? 0.45 : q === 'medium' ? 0.7 : 1;
  // r: density, g: height, b: leaf litter, a: dryness. 4 m texels; roads and water come from the terrain maps in the shader.
  const N = 512, map = new Uint8Array(N * N * 4), P = PLACES;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * 4 - HALF, z = (j + 0.5) * 4 - HALF, h = H(x, z), J = jungle(x, z, h), cv = coverAt(x, z), k = (j * N + i) * 4, alt = h > 140 ? 1 - grove(x, z, h) : 0, n = vnoise(x / 23 + 7, z / 23);
    let d = lerp(0.95, 0.16, J * smooth(0.15, 0.7, cv)), g = lerp(0.36 + 0.5 * smooth(0.45, 0.8, n), 0.3, J); d = lerp(d, 1, alt); g = lerp(g, 0.45, alt); if (h < 1.6) g += 0.25;
    for (const [m, dd, hh] of [['village', 0.55, 0.16], ['farms', 0.5, 0.14], ['town', 0.2, 0.12], ['campA', 0.25, 0.15], ['campB', 0.2, 0.15], ['sanctuary', 0.9, 0.3], ['glade', 0.95, 0.42], ['grove', 0.9, 0.36]]) { const p = P[m], w = smooth(p.r + 14, p.r - 4, Math.hypot(x - p.x, z - p.z)); d = lerp(d, dd, w); g = lerp(g, hh, w); }
    map[k] = d * 255; map[k + 1] = clamp(g) * 255; map[k + 2] = clamp(J * cv * 1.2) * (1 - alt) * 255; map[k + 3] = clamp(0.35 + (vnoise(x / 90, z / 90 + 3) - 0.5) * 1.3 + 0.15 * alt) * 255;
  }
  const tex = new THREE.DataTexture(map, N, N); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const BN = 1024, block = new Uint8Array(BN * BN), blockTex = new THREE.DataTexture(block, BN, BN, THREE.RedFormat); blockTex.minFilter = blockTex.magFilter = THREE.LinearFilter; blockTex.needsUpdate = true;
  const dis = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0));
  const un = { uG: { value: tex }, uBlock: { value: blockTex }, uHt: { value: terrain.heightTex }, uMk: { value: terrain.maskTex }, uDis: { value: dis }, uMap: { value: atlas.map }, uNMap: { value: atlas.nmap }, uRange: { value: new THREE.Vector4() } };
  const PARS = /* glsl */`
    attribute vec2 iT; attribute vec4 aB; uniform sampler2D uG,uBlock,uHt,uMk; uniform vec4 uDis[8]; varying vec4 vB; varying vec3 vK;
    ${GLSL_NOISE}
    float gH(vec2 p){return textureLod(uHt,(p+1024.)/2048.,0.).r;}
    vec2 tilePos(){ vec2 h=h22(iT*.125+3.7); vec2 q=aB.xy/8.; if(h.x>.5) q=q.yx; return iT+fract(q+h)*8.; }
    vec4 gMap(vec2 p){ vec2 u=(p+1024.)/2048.; vec4 g=textureLod(uG,u,0.); vec4 m=textureLod(uMk,u,0.); float c=vnoise(p*.55)*.6+vnoise(p*1.9+5.)*.4;
      g.r*=smoothstep(.55,.12,m.r+m.g)*(1.-smoothstep(.2,.6,textureLod(uBlock,u,0.).r)); g.r*=mix(mix(.35,1.35,smoothstep(.28,.62,c)),2.4*smoothstep(.50,.72,c),smoothstep(.55,.2,g.r)); g.g*=.55+.9*c; g.b*=1.-m.g; return g; }
    vec3 press(vec2 p){ vec3 o=vec3(0.); for(int i=0;i<8;i++){ vec4 d=uDis[i]; if(d.z<=0.) continue; vec2 v=p-d.xy; float l=length(v)+1e-3; float f=smoothstep(d.z*1.25+.5,d.z*.55,l); o.xy+=v/l*f; o.z=max(o.z,f); } return o; }`;
  const V_BLADE = /* glsl */`{ vec2 w=tilePos(); vec4 g=gMap(w); float h0=gH(w), d=distance(w,uEye.xz), lit=position.z; float r=aB.z, r2=aB.w;
      vec3 tn=normalize(vec3(gH(w-vec2(1.,0.))-gH(w+vec2(1.,0.)),2.,gH(w-vec2(0.,1.))-gH(w+vec2(0.,1.)))); float an=r2*6.2831853*7.; vec2 dr=vec2(cos(an),sin(an));
      float edge=smoothstep(uLod.w,uLod.z,d+r*2.5); float keep=step(r,(lit>.5?g.b*.9:g.r)*edge)*step(.12,h0)*step(.72,tn.y); vec3 pr=press(w); float t=position.y;
      if(lit>.5){ float s=.045+.075*fract(r2*13.); vec3 a=vec3(dr.x,0.,dr.y); a=normalize(a-tn*dot(a,tn)); vec3 b=cross(tn,a); P=vec3(w.x,h0+.015+.03*fract(r2*5.),w.y)+a*(t-.5)*s*2.+b*position.x*s*.55+tn*s*(abs(t-.5)*.8*fract(r2*9.)+.25*abs(position.x)); N=normalize(tn+a*(t-.5)*.8+b*position.x*.4); vB=vec4(t,position.x,1.,r2); vK=vec3(fract(r2*31.),g.a,1.); }
      else { float H=(.10+.62*g.g)*(.55+.75*fract(r2*17.)); float W=(.0045+.0045*fract(r2*3.))*(1.+d*.11); float wi=uWind*gust(w);
        vec2 le=dr*(.18+.55*fract(r2*23.)); le+=uWindDir*wi*(.38+.12*sin(uTime*4.5+w.x*2.1+w.y*1.7+r*6.)); le+=pr.xy*1.7; float fl=1.-pr.z*.62; H*=fl;
        vec2 off=le*t*t*H; float y=t*H*(1.-.30*min(dot(le,le),1.4)*t); vec3 sd=vec3(-dr.y,0.,dr.x); vec3 V=normalize(vec3(w.x,h0,w.y)-uEye); sd=normalize(mix(sd,normalize(cross(V,vec3(0.,1.,0.))),.55));
        P=vec3(w.x+off.x,h0-.02+y,w.y+off.y)+sd*position.x*W*(1.-t*.9); N=normalize(tn*1.1+sd*position.x*.55-vec3(le.x,-.2,le.y)*t*.35); vB=vec4(t,position.x,0.,r2); vK=vec3(fract(r2*31.),g.a,g.g); }
      if(keep<.5) P=vec3(0.,-9e4,0.); vW=P-uEye; vGN=N; vAux=vec4(1.,.5,.5,t); vFade=vec2(1.,0.); }`;
  const F_BLADE = /* glsl */`{ vec3 c; gN=normalize(vGN); if(vB.z>.5){ if(abs(vB.y)>pow(max(sin(vB.x*3.1416),0.),.7)) discard; float k=vK.x; c=k<.6?mix(vec3(.12,.075,.045),vec3(.20,.135,.08),k/.6):k<.85?vec3(.26,.16,.06):vec3(.10,.13,.03); c*=.7+.6*fract(vB.w*77.); c*=1.-.35*smoothstep(.2,.0,abs(vB.y)); gTr=.3; gRough=.75; gAO=.8*canopyAO(vW+uEye,0.); }
      else { c=mix(vec3(.068,.112,.022),vec3(.125,.165,.040),vK.x); c=mix(c,vec3(.24,.19,.085),smoothstep(.55,1.,vK.y*.75+fract(vB.w*57.)*.5)*.8); c*=mix(.42,1.18,vB.x); c*=.92+.16*step(0.,vB.y); gTr=.85*vB.x; gRough=.62; gSpec=.6; gAO=mix(.38,1.,vB.x)*canopyAO(vW+uEye,0.); }
      gTc=c*vec3(1.45,1.6,.6); diffuseColor=vec4(c,1.); }`;
  const V_CARD = /* glsl */`{ vec2 w=tilePos(); vec4 g=gMap(w); float h0=gH(w), d=distance(w,uEye.xz), r=aB.z, r2=aB.w, an=r2*44.; vec3 tn=normalize(vec3(gH(w-vec2(1.,0.))-gH(w+vec2(1.,0.)),2.,gH(w-vec2(0.,1.))-gH(w+vec2(0.,1.))));
      float edge=smoothstep(uLod.w,uLod.z,d+r*9.)*smoothstep(uLod.x,uLod.y,d+r2*4.); vec3 pr=press(w); float tall=step(.86,fract(r2*91.))*step(.5,g.g); float s=(.30+.85*g.g)*(.7+.6*fract(r2*17.))*(1.+.55*tall); float t=position.y; vec3 sd=vec3(cos(an),0.,sin(an));
      float wi=uWind*gust(w); vec2 le=uWindDir*wi*.32+pr.xy*1.1; P=vec3(w.x,h0-.03,w.y)+sd*position.x*s*.62+vec3(le.x*s*t*t,s*t*(1.-.6*pr.z),le.y*s*t*t); N=normalize(tn+vec3(le.x,0.,le.y)*.1);
      if(step(r,g.r)*edge*step(.12,h0)*step(.70,tn.y)<.02) P=vec3(0.,-9e4,0.); vB=vec4(position.x*.5+.5,t,tall,r2); vK=vec3(fract(r2*31.),g.a,edge); vW=P-uEye; vGN=N; vAux=vec4(1.,.5,.5,t); vFade=vec2(edge,0.); }`;
  const cg = CELLS.grass, ce = CELLS.egrass, rect = c => `vec4(${c.map(v => v.toFixed(5)).join(',')})`;
  const F_CARD = /* glsl */`{ float dt=ign(gl_FragCoord.xy+5.588238*uFrame); if(ign(gl_FragCoord.yx+3.31*uFrame)>vFade.x) discard; vec4 rc=vB.z>.5?${rect(ce)}:${rect(cg)}; vec2 u=rc.xy+clamp(vB.xy,.01,.985)*rc.zw; vec4 a=texture2D(uMap,u); float mip=max(0.,log2(max(fwidth(vB.x),fwidth(vB.y))*1024.)); if(a.a*(1.+mip*.28)<.30+.3*dt) discard; vec3 c=a.rgb/a.a; vec4 n=texture2D(uNMap,u); vec2 tn=n.rg/max(n.a,.02)*2.-1.;
      c*=mix(vec3(.72,.86,.72),vec3(1.12,1.0,.86),vK.y)*(.72+.45*vK.x); c*=mix(.5,1.,vB.y); gN=normalize(vGN+vec3(tn.x,0.,tn.y)*.45); gTr=.8; gTc=c*vec3(1.45,1.6,.6); gRough=.75; gSpec=.4; gAO=mix(.42,1.,vB.y)*canopyAO(vW+uEye,0.); diffuseColor=vec4(c,1.); }`;

  // tile meshes
  const blades = Math.round(5600 * K), leaves = Math.round(900 * K), cards = Math.round(420 * K);
  const mk = (build, vm, fm, lod, key, cap) => {
    const p = [], b = [], ix = []; build(p, b, ix); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(b, 4)); g.setIndex(ix); const it = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); it.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iT', it); g.instanceCount = 0;
    const m = new THREE.Mesh(g, inject(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, metalness: 0 }), { ...un, uLod: { value: lod }, uH: { value: 1 } }, { key, vh: PARS, vm, fh: 'uniform sampler2D uMap,uNMap; varying vec4 vB; varying vec3 vK;', fm })); m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.layers.set(1); object.add(m); return { m, g, it, cap, n: 0 };
  };
  const near = mk((p, b, ix) => {
    for (let k = 0; k < blades; k++) { const cx = r() * T, cz = r() * T, a = r(), c = r(), o = p.length / 3; for (const [s, t] of [[-1, 0], [1, 0], [-1, 0.5], [1, 0.5], [0, 1]]) { p.push(s, t, 0); b.push(cx, cz, a, c); } ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4); }
    for (let k = 0; k < leaves; k++) { const cx = r() * T, cz = r() * T, a = r(), c = r(), o = p.length / 3; for (const [s, t] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { p.push(s, t, 1); b.push(cx, cz, a, c); } ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  }, V_BLADE, F_BLADE, new THREE.Vector4(-2, -1, 15, 24), 'blade', 64);
  const far = mk((p, b, ix) => { for (let k = 0; k < cards; k++) { const cx = r() * T, cz = r() * T, a = r(), c = r(), o = p.length / 3; for (const [s, t] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { p.push(s, t, 0); b.push(cx, cz, a, c); } ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }, V_CARD, F_CARD, new THREE.Vector4(4, 14, 58, 88), 'card', 700);

  let stamped = false;
  function stamp() { // clear grass under buildings, posts and decks; runs on the first update so the order of module creation does not matter
    stamped = true; const seen = new Set(); if (ctx.colliders) for (const a of ctx.colliders.grid.values()) for (const c of a) { if (c.tag === 'tree' || !c.box || seen.has(c)) continue; seen.add(c); if (c.y0 > H(c.x, c.z) + 1.2) continue; const R = Math.hypot(c.hx, c.hz) + 2; for (let z = c.z - R; z <= c.z + R; z += 1) for (let x = c.x - R; x <= c.x + R; x += 1) { const dx = x - c.x, dz = z - c.z; if (Math.abs(dx * c.c - dz * c.sn) < c.hx + 0.3 && Math.abs(dx * c.sn + dz * c.c) < c.hz + 0.3) { const i = Math.floor((x + HALF) / 2), j = Math.floor((z + HALF) / 2); if (i >= 0 && j >= 0 && i < BN && j < BN) block[j * BN + i] = 255; } } }
    blockTex.needsUpdate = true;
  }
  const sp = new THREE.Sphere();
  function update(dt, eye, fr) {
    if (!stamped) stamp();
    const ds = ctx.disturbers || []; const s = ds.length > 8 ? [...ds].sort((a, b) => (a.x - eye.x) ** 2 + (a.z - eye.z) ** 2 - (b.x - eye.x) ** 2 - (b.z - eye.z) ** 2) : ds; for (let i = 0; i < 8; i++) { const d = s[i]; if (d) dis[i].set(d.x, d.z, d.r, 0); else dis[i].set(0, 0, 0, 0); }
    const g0 = H(eye.x, eye.z), up = Math.max(0, eye.y - g0); near.n = far.n = 0; const R = 88, i0 = Math.floor((eye.x - R) / T), i1 = Math.floor((eye.x + R) / T), j0 = Math.floor((eye.z - R) / T), j1 = Math.floor((eye.z + R) / T);
    if (up < 90) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i * T, z = j * T; if (x < -HALF || z < -HALF || x >= HALF || z >= HALF) continue; const dx = Math.max(x - eye.x, 0, eye.x - x - T), dz = Math.max(z - eye.z, 0, eye.z - z - T), d = Math.hypot(dx, dz, up * 0.7); if (d > R) continue;
      const h = H(x + T / 2, z + T / 2); if (h < -1.5) continue; sp.center.set(x + T / 2, h, z + T / 2); sp.radius = 8.5; if (!fr.intersectsSphere(sp)) continue;
      if (d < 24 && near.n < near.cap) { near.it.array[near.n * 2] = x; near.it.array[near.n * 2 + 1] = z; near.n++; } if (far.n < far.cap) { far.it.array[far.n * 2] = x; far.it.array[far.n * 2 + 1] = z; far.n++; }
    }
    for (const t of [near, far]) { t.g.instanceCount = t.n; t.m.visible = t.n > 0; t.it.needsUpdate = true; }
  }
  return { update };
}
