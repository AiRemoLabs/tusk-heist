// The waterfall: the stream above, the falling sheet, foam and mist where it lands. createFalls(ctx, H, rip, spray) -> { object, update(dt, eye), foot }
import * as THREE from 'three';
import { FALLS as F, samplePath } from '../core/layout.js';
const NOISE = `float h(vec2 p){ vec3 k=fract(vec3(p.xyx)*.1031); k+=dot(k,k.yzx+33.33); return fract((k.x+k.y)*k.z); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }`;
export function createFalls(ctx, H, rip, spray) {
  const U = { uT: { value: 0 }, uSun: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uDir: { value: new THREE.Vector3(0, 1, 0) } }, object = new THREE.Group(); object.name = 'falls'; object.matrixAutoUpdate = false;
  let lip = F.pool.z - F.pool.r; while (lip > F.z - 14 && H(F.x, lip) < F.top - 3) lip -= .25; const y0 = H(F.x, lip - 1) + .3, V0 = 2.7, END = Math.sqrt((y0 + .3) / 4.905), wall = y => { let m = lip; for (const x of [-2.5, 0, 2.5]) { let z = lip - 1; while (z < lip + 16 && H(F.x + x, z) > y - .2) z += .2; m = Math.max(m, z); } return m; };
  // The water leaps out, but where the rock stands further out it runs down over it.
  const line = []; for (let i = 0, z = lip; i <= 46; i++) { const T = i / 46 * END, y = y0 - 4.905 * T * T; z = Math.max(z, lip + V0 * T, i ? wall(y) + .75 : -1e9); line.push(z); } for (let q = 0; q < 3; q++) for (let i = 1; i < 46; i++) line[i] = Math.max(line[i], (line[i - 1] + line[i + 1]) / 2);
  const foot = { x: F.x, z: line[46] + .3 };
  // One strip from the head of the stream to the pool. uv.x runs across, uv.y is the time a drop needs to get there, so everything speeds up as it falls.
  const path = samplePath(F.stream, 1.5).filter(p => p[1] < lip - .5).reverse(), P = [], UV = [], K = [], I = [], NU = 18;
  const strip = (off, k, seed, stream) => {
    const rows = []; if (stream) { let t = -path.length * 1.5 / 3.2; for (const [x, z] of path) { rows.push([x, null, z, 1.5, t, 0]); t += 1.5 / 3.2; } }
    for (let i = 0; i <= 46; i++) { const T = i / 46 * END; rows.push([F.x, y0 - 4.905 * T * T, line[i] + off * Math.min(1, T) * .6, 2.6 + T * .85, T, 1]); } const b0 = P.length / 3;
    rows.forEach(([x, y, z, w, T, fall], j) => { for (let i = 0; i <= NU; i++) { const u = i / NU * 2 - 1, xx = x + u * w + (fall ? Math.sin(T * 2.1 + seed) * .25 * T : 0), zz = z + (fall ? (1 - u * u) * .5 * T * .4 + Math.sin(u * 5 + seed) * .16 * Math.min(1, T * 2) : 0); P.push(xx, y ?? H(xx, zz) + .10 + (1 - u * u) * .14, zz); UV.push(u, T); K.push(k, seed); if (j && i < NU) { const a = b0 + j * (NU + 1) + i, c = a - NU - 1; I.push(c, a, c + 1, c + 1, a, a + 1); } } });
  };
  strip(-.7, .9, 3.1, false); strip(0, 1, 0, true); strip(.6, .55, 7.7, false);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aK', new THREE.Float32BufferAttribute(K, 2)); g.setIndex(I);
  const sheet = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: U, vertexShader: 'attribute vec2 aK; varying vec2 q,k; varying vec3 w; void main(){ q=uv; k=aK; w=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 q,k; varying vec3 w; uniform float uT; uniform vec3 uSun,uAmb,uDir; ${NOISE}
      void main(){ float fall=smoothstep(.0,.5,q.y), t=q.y-uT, x=q.x*3.+k.y; float a=n(vec2(x*3.2,t*3.1)),b=n(vec2(x*8.+3.,t*5.3)),c=n(vec2(x*21.,t*8.7)); float s=a*.46+b*.32+c*.22;
      float late=smoothstep(.5,${END.toFixed(2)},q.y), edge=1.-smoothstep(.62-.25*late,1.,abs(q.x)+(b-.5)*.5); float al=mix(.55+.4*s,smoothstep(.30+.10*late,.62,s+.16*(1.-late)),fall)*edge*k.x; al*=1.-.25*late; al*=smoothstep(${(-path.length * 1.5 / 3.2).toFixed(2)},${(-path.length * 1.5 / 3.2 + 2).toFixed(2)},q.y);
      float foam=mix(smoothstep(.45,.7,s),1.,fall); vec3 nrm=normalize(vec3(q.x*.7+(a-.5)*1.4,.35+(b-.5),.9)); float d=.35+.65*max(dot(nrm,uDir),0.), th=pow(max(dot(normalize(w-cameraPosition),uDir),0.),5.);
      vec3 col=(uAmb*(.75+.6*s)+uSun*(.10+.05*s)*d+uSun*th*.18)*mix(vec3(.42,.5,.46),vec3(1.),foam); gl_FragColor=vec4(col*mix(vec3(1.),vec3(.60,.68,.70)*(.62+.6*s),fall),clamp(al,0.,1.)*mix(.70,.80,fall)); }` })); sheet.renderOrder = 2;
  // Foam that wells up under the fall and drifts outward.
  const R = 13, ring = new THREE.Mesh(new THREE.CircleGeometry(R, 40).rotateX(-Math.PI / 2).translate(foot.x, .07, foot.z), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U, vertexShader: `varying vec2 p; void main(){ p=position.xz-vec2(${foot.x.toFixed(2)},${foot.z.toFixed(2)}); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 p; uniform float uT; uniform vec3 uSun,uAmb,uDir; ${NOISE}
      void main(){ vec2 e=p*vec2(.62,1.); float r=length(e); vec2 d=p/max(length(p),.01); float a=0.; for(int i=0;i<2;i++){ float f=fract(uT*.35+float(i)*.5); vec2 q=p-d*f*3.2; float k=n(q*1.1+float(i)*9.)*.5+n(q*3.1)*.32+n(q*8.)*.18; a+=k*(1.-abs(f*2.-1.)); }
      float al=smoothstep(.36+r*.032,.62+r*.03,a+.32*exp(-r*r*.10))*smoothstep(${R.toFixed(1)},${(R * .45).toFixed(1)},length(p)); gl_FragColor=vec4((uAmb*1.15+uSun*(.06+.10*max(uDir.y,0.)))*.6,al*.12); }` })); ring.renderOrder = 1;
  const MN = 46, m = new THREE.InstancedBufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); m.setIndex([0, 1, 2, 1, 3, 2]); m.setAttribute('sd', new THREE.InstancedBufferAttribute(new Float32Array(MN * 4).map(() => Math.random()), 4)); m.instanceCount = MN;
  const mist = new THREE.Mesh(m, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U, vertexShader: `attribute vec4 sd; uniform float uT; varying vec2 q; varying float a,s; void main(){ q=position.xy; s=sd.w*31.; float f=fract(uT*(.07+.06*sd.x)+sd.y); vec3 c=vec3(${foot.x.toFixed(2)},.3,${foot.z.toFixed(2)})+vec3((sd.z-.5)*(7.+11.*f),(1.+7.*sd.w)*f+1.,(sd.x-.35)*5.+f*(5.+9.*sd.z)); vec4 v=viewMatrix*vec4(c,1.); float z=1.6+4.6*f; v.xy+=position.xy*z; a=sin(3.1416*sqrt(f))*smoothstep(1.,7.,-v.z); gl_Position=projectionMatrix*v; }`,
    fragmentShader: `varying vec2 q; varying float a,s; uniform float uT; uniform vec3 uSun,uAmb; ${NOISE} void main(){ float r=dot(q,q); if(r>1.) discard; float k=n(q*1.6+s+uT*.12)*.6+n(q*3.7-s)*.4; gl_FragColor=vec4((uAmb*1.2+uSun*.10)*.75,(1.-r)*(1.-r)*a*smoothstep(.2,.8,k)*.07); }` })); mist.layers.set(1); mist.renderOrder = 6;
  for (const o of [sheet, ring, mist]) { o.frustumCulled = o !== mist; o.matrixAutoUpdate = false; object.add(o); }
  const sky = new THREE.Color(.25, .3, .38); let tick = 0;
  return { object, foot, height: y0, update(dt, eye) {
    U.uT.value += dt; const l = ctx.sun?.light; if (l) { U.uSun.value.copy(ctx.sun.color).multiplyScalar(l.intensity); U.uAmb.value.copy(U.uSun.value).multiplyScalar(.05).lerp(sky, .6).multiplyScalar(ctx.sun.night > .5 ? .1 : 1); U.uDir.value.copy(ctx.sun.dir); }
    const d = Math.hypot(eye.x - foot.x, eye.z - foot.z); object.visible = d < 1100; mist.visible = d < 260; if (d > 75) return;
    tick -= dt; if (tick <= 0) { tick = .09; const x = foot.x + (Math.random() - .5) * 7, z = foot.z + (Math.random() - .5) * 3; rip.drop(x, z, .5, .012); if (Math.random() < .5) spray.burst(x, z, .7, 0, .6); }
  } };
}
