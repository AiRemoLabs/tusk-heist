// River and lake at WATER_LEVEL. createWater(ctx) -> { object, update(dt), prerender(dt), heightAt(x,z), waves }
// prerender() bakes this frame's waves, steps the ripple simulation and renders the mirrored scene. Call it before pipeline.render().
import * as THREE from 'three';
import { createAqua } from './aqua.js';
import { createFalls } from './falls.js';
import { RIVER, LAKE, FALLS, WATER_LEVEL, samplePath } from '../core/layout.js';
import { mirror, U, clamp, smooth, lerp, GLSL_NOISE } from './plants/shared.js';
import { createWaves, bakeFoam, createRipples, TILE, SIZE } from './water-waves.js';
import { createSpray } from './water-spray.js';

const T = 16, FT = 64;
export function createWater(ctx) {
  const { renderer, scene, terrain } = ctx, H = (x, z) => terrain.heightAt(x, z), q = ctx.quality?.level || 'high';
  // ---- flow map: rg direction * speed (m/s, +-2), b: ford riffles ----
  const N = 512, fl = new Uint8Array(N * N * 4), path = samplePath(RIVER.points, 6), best = new Float32Array(N * N).fill(1e9), fx = new Float32Array(N * N), fz = new Float32Array(N * N);
  for (let k = 0; k < path.length; k++) { const a = path[Math.max(0, k - 2)], b = path[Math.min(path.length - 1, k + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, [x, z] = path[k], i0 = Math.max(0, ((x - 60 + 1024) / 4) | 0), i1 = Math.min(N - 1, ((x + 60 + 1024) / 4) | 0), j0 = Math.max(0, ((z - 60 + 1024) / 4) | 0), j1 = Math.min(N - 1, ((z + 60 + 1024) / 4) | 0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot((i + 0.5) * 4 - 1024 - x, (j + 0.5) * 4 - 1024 - z), m = j * N + i; if (d < best[m]) { best[m] = d; const lk = smooth(LAKE.r + 40, LAKE.r - 40, Math.hypot(x - LAKE.x, z - LAKE.z)), s = lerp(0.35, 1, smooth(26, 4, d)) * lerp(0.85, 0.08, lk); fx[m] = (b[0] - a[0]) / l * s; fz[m] = (b[1] - a[1]) / l * s; } } }
  { const ch = samplePath(FALLS.channel, 4); ch.forEach(([x, z], k) => { const a = ch[Math.max(0, k - 2)], b = ch[Math.min(ch.length - 1, k + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, near = 26; for (let j = Math.floor((z - near + 1024) / 4); j <= (z + near + 1024) / 4; j++) for (let i = Math.floor((x - near + 1024) / 4); i <= (x + near + 1024) / 4; i++) { const m = j * N + i, d = Math.hypot((i + 0.5) * 4 - 1024 - x, (j + 0.5) * 4 - 1024 - z); if (d < near && d < best[m]) { best[m] = d; const s = lerp(0.2, 0.7, smooth(24, 5, d)); fx[m] = (b[0] - a[0]) / l * s; fz[m] = (b[1] - a[1]) / l * s; } } }); }
  for (let m = 0; m < N * N; m++) { const x = (m % N + 0.5) * 4 - 1024, z = (Math.floor(m / N) + 0.5) * 4 - 1024, ford = smooth(RIVER.ford.r + 16, RIVER.ford.r - 6, Math.hypot(x - RIVER.ford.x, z - RIVER.ford.z)), k = 1 + 0.75 * ford; fl[m * 4] = clamp(fx[m] * k / 4 + 0.5) * 255; fl[m * 4 + 1] = clamp(fz[m] * k / 4 + 0.5) * 255; fl[m * 4 + 2] = ford * 255; fl[m * 4 + 3] = 255; }
  const flow = new THREE.DataTexture(fl, N, N); flow.minFilter = flow.magFilter = THREE.LinearFilter; flow.needsUpdate = true;
  const waves = createWaves(renderer), foam = bakeFoam(renderer), uT = { tH: { value: terrain.heightTex }, tFlow: { value: flow } }, rip = createRipples(ctx, uT), spray = createSpray(ctx), falls = createFalls(ctx, H, rip, spray), aqua = createAqua(ctx, H, uT.tFlow);

  // ---- mirror ----
  const size = renderer.getDrawingBufferSize(new THREE.Vector2()), scale = q === 'high' ? 0.5 : q === 'medium' ? 0.4 : 0.3;
  const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x * scale | 0), Math.max(1, size.y * scale | 0), { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }), cam = new THREE.PerspectiveCamera(); rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height, THREE.UnsignedIntType); cam.layers.set(0); cam.matrixAutoUpdate = false; cam.matrixWorldAutoUpdate = false;

  // ---- surface ----
  const un = { ...uT, tHF: { value: terrain.farHeightTex || terrain.heightTex }, uHF: { value: terrain.farHeightTex ? 1 : 0 }, tA: { value: waves.tex[0] }, tB: { value: waves.tex[1] }, tFoam: { value: foam }, tRip: { value: null }, uOrg: { value: rip.org }, tMir: { value: rt.texture }, tMirZ: { value: rt.depthTexture }, uMirVP: { value: new THREE.Matrix4() }, uMirInv: { value: new THREE.Matrix4() }, uMirHaze: { value: new THREE.Vector2(4e-4, 150) }, uMirOn: { value: 0 }, uTime: { value: 0 }, uWind: { value: 0.5 }, uSig: { value: new THREE.Vector2(...waves.sigma2) }, uEye: U.uEye };
  const mat = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: true, roughness: 1, metalness: 0, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  const COMMON = /* glsl */`
    uniform sampler2D tH,tHF,tFlow,tA,tB,tRip; uniform float uTime,uWind,uHF; uniform vec2 uOrg; uniform vec3 uEye;
    float bedH(vec2 p){ return max(abs(p.x),abs(p.y))<1023.||uHF<.5?textureLod(tH,(p+1024.)/2048.,0.).r:textureLod(tHF,(p+4096.)/8192.,0.).r; }
    vec4 ripple(vec2 p){ vec2 u=(p-uOrg)/${SIZE}.+.5; vec2 e=smoothstep(vec2(.5),vec2(.45),abs(u-.5)); return textureLod(tRip,u,0.)*e.x*e.y; }`;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, un);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${COMMON}\nattribute vec3 iT; varying vec3 vWp;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);')
      .replace('#include <begin_vertex>', `vec2 wp=iT.xy+position.xz*iT.z; float nf=smoothstep(46.,24.,distance(wp,uEye.xz)); float yy=0.; if(nf>0.){ float dp=smoothstep(0.,.6,-bedH(wp)); yy=(textureLod(tA,wp/${TILE[0].toFixed(1)},1.).z*(.6+.8*uWind)*dp+ripple(wp).r)*nf; } vec3 transformed=vec3(wp.x,${WATER_LEVEL.toFixed(3)}+yy,wp.y); vWp=transformed;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}\n${GLSL_NOISE}
      uniform sampler2D tFoam,tMir; uniform highp sampler2D tMirZ; uniform mat4 uMirVP,uMirInv; uniform vec2 uMirHaze; float wMirT; uniform float uMirOn; uniform vec2 uSig; varying vec3 vWp;
      vec3 wN; float wR,wF,wA,wFoam; vec3 wMir; float wMirK;
      // two flow phases blended so the pattern drifts downstream without stretching
      vec4 flowTex(sampler2D t,vec2 p,float L,vec2 f,vec2 ph,float w){ return mix(texture2D(t,(p-f*ph.x)/L),texture2D(t,(p-f*ph.y)/L+.37),w); }`)
      .replace('#include <map_fragment>', /* glsl */`{
        vec2 p=vWp.xz; vec3 V=normalize(uEye-vWp); float dist=distance(uEye,vWp), bed=bedH(p), dep=max(0.,${WATER_LEVEL.toFixed(3)}-bed); if(bed>.06) discard;
        vec4 ft=textureLod(tFlow,(p+1024.)/2048.,0.); vec2 f=(ft.xy*2.-1.)*2.; float sp=length(f), sh=ft.z;
        const float PR=5.; float jit=vnoise(p*.05)*PR; vec2 ph=vec2(mod(uTime+jit,PR),mod(uTime+jit+PR*.5,PR)); float w=abs(ph.x/PR*2.-1.); vec2 pc=ph-PR*.5; mat2 M=mat2(.8,.6,-.6,.8);
        float calm=.55+.45*vnoise(p*.021+uTime*.03), gustK=mix(.7,1.25,vnoise(p*.06-uTime*.18))*(.55+.9*uWind);
        vec4 a=flowTex(tA,p,${TILE[0].toFixed(1)},f,pc,w), b=flowTex(tB,p,${TILE[1].toFixed(1)},f,pc,w), b2=flowTex(tB,M*p*.43,${TILE[1].toFixed(1)},M*f*.43,pc,w);
        float shal=smoothstep(.05,.7,dep), riff=sh*smoothstep(1.1,.35,dep)*smoothstep(.2,1.,sp);
        vec2 sl=a.xy*calm*gustK*mix(.35,1.,shal)+b.xy*gustK*calm*(.75+1.6*riff)+(b2.xy*M)*(.55+1.9*riff)*gustK;
        vec4 rp=ripple(p); if(dist<50.){ float e=${(SIZE / 512).toFixed(4)}; sl+=vec2(ripple(p+vec2(e,0.)).r-ripple(p-vec2(e,0.)).r,ripple(p+vec2(0.,e)).r-ripple(p-vec2(0.,e)).r)/(2.*e)*.5; }
        // eddies and boils drifting with the current
        sl+=(vec2(vnoise((p-f*pc.x)*.6),vnoise((p-f*pc.x)*.6+9.))-.5)*.05*sp*(1.-w)+(vec2(vnoise((p-f*pc.y)*.6+5.),vnoise((p-f*pc.y)*.6+14.))-.5)*.05*sp*w;
        wN=normalize(vec3(-sl.x,1.,-sl.y)); if(dot(wN,V)<.02) wN=normalize(wN+V*(.03-dot(wN,V)));
        // slope variance lost to minification becomes roughness, so glitter widens with distance instead of aliasing
        float px=dist*.0012/max(V.y,.06); float lost=uSig.y*smoothstep(.02,.9,px)*1.5+uSig.x*smoothstep(.5,9.,px); wR=pow(.00045+2.*lost*gustK*calm*.8+.004*riff,.25); wR=clamp(wR,.125,.42);
        float ndv=max(dot(wN,V),0.); wF=.02+.98*pow(1.-ndv,5.)/(1.+26.*wR*wR*wR);
        // foam
        vec4 fo=flowTex(tFoam,p*.42,1.,f*.42,pc,w); float fb=flowTex(tFoam,p*.09,1.,f*.09,pc,w).g; float edgeN=vnoise(p*1.3+uTime*.15)*.6+fo.g*.5; float lap=.5+.5*sin(uTime*.9+vnoise(p*.35)*9.);
        float bank=smoothstep(.13+.08*lap,.0,dep)*smoothstep(.45,.85,edgeN+.18*sp)*.14; float rf=riff*smoothstep(.80,1.06,fb+fo.g*.35+sh*.12+b.w*.5+a.w*.8); float crest=smoothstep(.17,.30,a.w*gustK+b.w*.25)*.05*shal; 
        float fm=min(bank+rf*.3+crest+rp.b*.30,.5); wFoam=smoothstep(.0,1.,fm*(.35+1.1*fo.r))*.6; // only a trace: water keeps its own colour, nothing on it turns white
        // silt: optical depth along the refracted ray
        float cr=sqrt(1.-(1.-V.y*V.y)*.565), len=dep/cr*(1.+1./max(.35,cr))*.5; float silt=.75+.5*vnoise((p-f*pc.x)*.12)*(1.-w)+.5*vnoise((p-f*pc.y)*.12+4.)*w; float lakeK=smoothstep(${LAKE.r + 30}.,${LAKE.r - 60}.,distance(p,vec2(${LAKE.x}.,${LAKE.z}.)));
        wA=1.-exp(-len*mix(1.9,1.1,lakeK)*silt); vec3 deep=mix(vec3(.031,.038,.018),vec3(.018,.036,.024),lakeK), shw=vec3(.088,.077,.042); vec3 sc=mix(shw,deep,smoothstep(.1,1.9,dep*silt)); sc*=mix(.9,1.15,fb);
        diffuseColor=vec4(mix(sc,vec3(.34,.35,.30),wFoam),1.); wR=mix(wR,.7,wFoam); wF*=1.-.8*wFoam; wA=mix(wA,1.,wFoam);
        // mirror lookup: follow the bent reflection for a few metres, then project into the mirror image
        vec3 R=reflect(-V,wN); R.y=max(R.y,.02); vec4 mp=uMirVP*vec4(vec3(p.x,${WATER_LEVEL.toFixed(3)},p.y)+R*mix(7.,26.,smoothstep(5.,120.,dist)),1.); vec2 mu=mp.xy/mp.w*.5+.5; wMirK=uMirOn*step(0.,mp.w)*(1.-smoothstep(.0,.25,max(max(-mu.x,mu.x-1.),max(-mu.y,mu.y-1.)))); wMir=textureLod(tMir,clamp(mu,.002,.998),clamp((wR-.125)*9.,0.,4.)).rgb;
        // air between the water and what it mirrors: the main image gets its haze from the depth buffer, the mirror image gets it here
        wMirT=1.; float mz=textureLod(tMirZ,clamp(mu,.002,.998),0.).r; if(wMirK>0.&&mz<.9999999){ vec4 q=uMirInv*vec4(clamp(mu,.002,.998)*2.-1.,mz*2.-1.,1.); vec3 hit=q.xyz/q.w; wMirT=exp(-uMirHaze.x*exp(-abs(hit.y)*.5/uMirHaze.y)*distance(hit,vWp)); }
      }`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize((viewMatrix*vec4(wN,0.)).xyz); vec3 nonPerturbedNormal=normal;').replace('#include <normal_fragment_maps>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=wR;')
      .replace('#include <lights_fragment_end>', 'vec3 mirS=mix(radiance,mix(radiance*.72,wMir,wMirT),wMirK); mirS/=1.+.28*max(mirS.r,max(mirS.g,mirS.b)); reflectedLight.indirectDiffuse+=irradiance*BRDF_Lambert(diffuseColor.rgb);')
      .replace('#include <opaque_fragment>', `float al=1.-(1.-wA)*(1.-wF); vec3 body=(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)*wA*(1.-wF); gl_FragColor=vec4(body+min(reflectedLight.directSpecular,vec3(7.))*.5*(1.-wFoam)+mirS*wF,al);`)
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
  mat.customProgramCacheKey = () => 'water';
  const mkTiles = (seg, cap) => { const p = new THREE.PlaneGeometry(1, 1, seg, seg).rotateX(-Math.PI / 2).translate(0.5, 0, 0.5), g = new THREE.InstancedBufferGeometry(); g.index = p.index; g.setAttribute('position', p.attributes.position); g.setAttribute('normal', p.attributes.normal); const it = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); it.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iT', it); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.layers.set(2); m.renderOrder = -5; return { m, g, it, cap, n: 0 }; };
  const tiles = []; const scan = (R, S, st, skip) => { for (let z = -R; z < R; z += S) for (let x = -R; x < R; x += S) { if (skip && x >= -1024 && z >= -1024 && x + S <= 1024 && z + S <= 1024) continue; let lo = 1e9; for (let b = 0; b <= S; b += st) for (let a = 0; a <= S; a += st) lo = Math.min(lo, H(x + a, z + b)); if (lo < 0.05) tiles.push([x, z, S]); } };
  scan(1024, T, 4, false); if (terrain.farHeightTex) scan(4096, FT, 8, true);   // the river goes on west to x = -4096
  const near = mkTiles(28, 60), far = mkTiles(1, tiles.length + 1), object = new THREE.Group(); object.name = 'water'; object.matrixAutoUpdate = false; object.add(near.m, far.m, spray.object, falls.object, aqua.object); scene.add(object);

  const eye = new THREE.Vector3(), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sp = new THREE.Sphere(), refl = new THREE.Matrix4().makeScale(1, -1, 1), plane = new THREE.Plane(), clip = new THREE.Vector4(), qv = new THREE.Vector4(); refl.elements[13] = 2 * WATER_LEVEL;
  const st = { visible: false, nearest: 1e9, mirrored: false, tiles: tiles.length }; let time = 0;
  function update(dt) {
    time += dt; un.uTime.value = time; un.uWind.value = ctx.wind?.strength?.value ?? 0.5; const c = ctx.camera; c.updateMatrixWorld(); eye.setFromMatrixPosition(c.matrixWorld); U.uEye.value.copy(eye); fr.setFromProjectionMatrix(pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    near.n = far.n = 0; st.nearest = 1e9; for (const t of tiles) { const S = t[2]; sp.center.set(t[0] + S / 2, 0, t[1] + S / 2); sp.radius = S * 0.72; if (!fr.intersectsSphere(sp)) continue; const d = Math.hypot(Math.max(t[0] - eye.x, 0, eye.x - t[0] - S), Math.max(t[1] - eye.z, 0, eye.z - t[1] - S)); st.nearest = Math.min(st.nearest, d); const L = d < 48 && S === T && near.n < near.cap ? near : far; L.it.array[L.n * 3] = t[0]; L.it.array[L.n * 3 + 1] = t[1]; L.it.array[L.n * 3 + 2] = S; L.n++; }
    for (const l of [near, far]) { l.g.instanceCount = l.n; l.m.visible = l.n > 0; l.it.needsUpdate = true; } st.visible = near.n + far.n > 0 && eye.y > WATER_LEVEL; spray.update(dt, H); falls.update(dt, eye); aqua.update(dt, eye, (x, z, r, amp) => rip.drop(x, z, r, amp));
  }
  function prerender(dt = 1 / 60) {
    st.mirrored = false; un.uMirOn.value = 0; un.tRip.value = rip.tex; if (!st.visible) return; waves.update(time);
    if (st.nearest < 70) { const ds = ctx.disturbers || []; rip.update(Math.max(dt, 1e-3), eye, ds.length > 8 ? [...ds].sort((a, b) => (a.x - eye.x) ** 2 + (a.z - eye.z) ** 2 - (b.x - eye.x) ** 2 - (b.z - eye.z) ** 2) : ds, H); un.tRip.value = rip.tex; }
    if (st.nearest > 420) return; // the environment map is enough that far out
    renderer.getDrawingBufferSize(size); const w = Math.max(1, size.x * scale | 0), h = Math.max(1, size.y * scale | 0); if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    const c = ctx.camera; cam.projectionMatrix.copy(c.projectionMatrix); cam.projectionMatrix.elements[0] /= 1.16; cam.projectionMatrix.elements[5] /= 1.10; cam.near = c.near; cam.far = c.far;
    // Reflect the world matrix, then flip local y so triangle winding stays intact. uMirVP uses the same matrices, so the lookup agrees.
    cam.matrixWorld.multiplyMatrices(refl, c.matrixWorld); { const e = cam.matrixWorld.elements; e[4] = -e[4]; e[5] = -e[5]; e[6] = -e[6]; } cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    plane.setComponents(0, 1, 0, -WATER_LEVEL + 0.03).applyMatrix4(cam.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); // oblique near plane at the surface (Lengyel)
    const P = cam.projectionMatrix.elements; un.uMirVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); qv.set((Math.sign(clip.x) + P[8]) / P[0], (Math.sign(clip.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); clip.multiplyScalar(2 / clip.dot(qv)); P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1; P[14] = clip.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    un.uMirInv.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); { const a = ctx.pipeline?.params?.(); if (a) un.uMirHaze.value.set(a.haze, a.hazeH); }
    const old = renderer.getRenderTarget(), au = renderer.shadowMap.autoUpdate, nu = renderer.shadowMap.needsUpdate; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false; mirror.on = true; U.uMirror.value = 1;
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
    mirror.on = false; U.uMirror.value = 0; renderer.setRenderTarget(old); renderer.shadowMap.autoUpdate = au; renderer.shadowMap.needsUpdate = nu; un.uMirOn.value = 1; st.mirrored = true;
  }
  // A splash of strength s (0.2 a step, 1 a wheel, 2 an elephant), a lone ring, and a drop falling from something wet.
  const splash = (x, z, s = 1, vx = 0, vz = 0) => { if (H(x, z) > -0.02) return; spray.burst(x, z, s, vx, vz); rip.drop(x, z, 0.22 + 0.3 * s, Math.min(0.013, 0.002 + 0.006 * s)); }, ripple = (x, z, r, amp) => rip.drop(x, z, r, amp), drip = (x, y, z, floor, vx, vz) => spray.drip(x, y, z, floor, vx, vz);
  return { object, falls, aqua, update, prerender, splash, ripple, drip, heightAt: () => WATER_LEVEL, waves: waves.count, state: st, mirrorTex: rt.texture, _: { rip, flow } };
}
