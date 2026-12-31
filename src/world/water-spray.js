// Droplets and mist thrown up by things moving through shallow water. One instanced mesh, layer 1.
import * as THREE from 'three';
import { smooth } from './plants/shared.js';
export function createSpray(ctx, CAP = 2200) {
  const g = new THREE.InstancedBufferGeometry(), a = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]); g.setAttribute('iA', a); g.setAttribute('iB', b); g.instanceCount = 0;
  const u = { uSun: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uDir: { value: new THREE.Vector3() } };
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: u, vertexShader: `attribute vec4 iA,iB; varying vec2 q; varying float vA,vF,vS,vY; varying vec3 vP; void main(){ q=position.xy; vS=floor(iB.w); vA=fract(iB.w); vec4 c=viewMatrix*vec4(iA.xyz,1.); vec3 vv=(viewMatrix*vec4(iB.xyz,0.)).xyz; vec2 d=vv.xy; float sp=length(d); d=sp>.05?d/sp:vec2(0.,1.); vF=step(1.,vS); float st=mix(1.+sp*.55,1.+min(sp*.12,.9)*step(100.,vS),vF); c.xy+=(vec2(d.y,-d.x)*position.x+d*position.y*st)*iA.w; vP=c.xyz; vY=dot(viewMatrix[1].xyz,c.xyz)+cameraPosition.y; gl_Position=projectionMatrix*c; }`,
    fragmentShader: `varying vec2 q; varying float vA,vF,vS,vY; varying vec3 vP; uniform vec3 uSun,uAmb,uDir;
      float h(vec2 p){ vec3 k=fract(vec3(p.xyx)*.1031); k+=dot(k,k.yzx+33.33); return fract((k.x+k.y)*k.z); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ float r=dot(q,q); if(r>1.) discard; float a=mix(smoothstep(1.,.2,r),exp(-r*3.2)*(1.-r),vF);
      if(vS>=100.){ vec2 c=q*2.3+vS*7.3; float k=n(c)*.4+n(c*3.1)*.33+n(c*8.3)*.27; a=smoothstep(.50,.70,k+.12*(1.-r)-.34*r+vA*.12)*(1.-r*r); a*=.55+.45*n(c*17.); } a*=vA*mix(1.,smoothstep(-.02,.16,vY),vF); vec3 V=normalize(vP), L=normalize((viewMatrix*vec4(uDir,0.)).xyz); float f=.25+2.2*pow(max(dot(V,L),0.),6.); gl_FragColor=vec4((uAmb*mix(.8,1.25,vF)+uSun*f*.16)*.72,a); }` });
  const m = new THREE.Mesh(g, mat), sky = new THREE.Color(0.25, 0.3, 0.38); m.frustumCulled = false; m.layers.set(1); m.matrixAutoUpdate = false; const P = [], rnd = Math.random;
  // Crown: drops leave a ring outward and up, with a few torn sheets when it is strong.
  function burst(x, z, s, vx = 0, vz = 0) {
    const n = Math.round(10 + 46 * s); for (let i = 0; i < n && P.length < CAP; i++) { const a = rnd() * 6.283, sheet = s > 0.45 && rnd() < 0.16, mist = !sheet && rnd() < 0.05, r = 0.10 + 0.22 * s, up = (0.7 + rnd() * 1.5) * Math.sqrt(0.35 + s * 1.5), out = (0.35 + rnd() * 0.9) * Math.sqrt(0.25 + s);
      P.push({ x: x + Math.cos(a) * r, y: 0.02, z: z + Math.sin(a) * r, vx: Math.cos(a) * out + vx, vy: up * (sheet ? 0.8 : 1), vz: Math.sin(a) * out + vz, s: mist ? 0.08 + 0.1 * s : sheet ? 0.05 + rnd() * 0.07 * (1 + s) : 0.004 + rnd() * rnd() * (0.010 + 0.010 * s), t: 0, l: mist ? 0.7 : sheet ? 0.55 : 1.2, kind: mist ? 1 : sheet ? 2 : 0, id: sheet ? 100 + Math.floor(rnd() * 900) : mist ? 1 : 0 }); }
  }
  function drip(x, y, z, floor, vx = 0, vz = 0) { if (P.length < CAP) P.push({ x, y, z, vx: vx * 0.7, vy: -0.1, vz: vz * 0.7, s: 0.004 + rnd() * 0.004, t: 0, l: 1, kind: 0, id: 0, floor }); }
  return { object: m, burst, drip, update(dt, H) {
    if (ctx.sun?.light) { u.uSun.value.copy(ctx.sun.color).multiplyScalar(ctx.sun.light.intensity); u.uAmb.value.copy(u.uSun.value).multiplyScalar(0.05).lerp(sky, 0.6).multiplyScalar(ctx.sun.night > 0.5 ? 0.1 : 1); u.uDir.value.copy(ctx.sun.dir); }
    for (const d of ctx.disturbers || []) { const s = Math.hypot(d.vx || 0, d.vz || 0); if (s < 0.9 || (d.y ?? 0) > -0.02) continue; const h = H(d.x, d.z); if (h > -0.02) continue; const deep = Math.min(1, -h / 0.5); const wheel = smooth(2.5, 6, s), n = Math.floor(dt * (d.kind === 'player' ? Math.min(70, s * s * 5) : Math.min(260, s * s * 4.5 * d.r) + 700 * wheel) * (0.4 + 0.6 * deep) + rnd()); const ux = d.vx / s, uz = d.vz / s;
      for (let i = 0; i < n && P.length < CAP; i++) {
        // kind 0 droplet, 1 mist, 2 torn sheet thrown sideways by a wheel
        const side = rnd() < 0.5 ? -1 : 1, u = rnd(), kind = u < 0.07 ? 1 : u < 0.07 + 0.24 * wheel ? 2 : 0, k = Math.min(s, 11), f = kind === 2 ? (rnd() < 0.65 ? 0.95 : -0.75) + rnd() * 0.3 : rnd() * 1.6 - 0.6, out = k * (0.12 + rnd() * (0.32 + 0.12 * wheel)), v = (0.5 + rnd()) * Math.sqrt(k) * (0.95 + 0.35 * wheel);
        P.push({ x: d.x + ux * d.r * f - uz * side * d.r * 0.62, y: 0.02, z: d.z + uz * d.r * f + ux * side * d.r * 0.62, vx: d.vx * 0.35 - uz * side * out + (rnd() - 0.5) * 0.8, vy: kind === 2 ? v * 0.85 : v, vz: d.vz * 0.35 + ux * side * out + (rnd() - 0.5) * 0.8,
          s: kind === 1 ? 0.12 + rnd() * 0.2 : kind === 2 ? 0.08 + rnd() * 0.12 : 0.004 + rnd() * rnd() * (0.012 + 0.012 * wheel), t: 0, l: kind === 1 ? 0.8 + 0.5 * wheel : kind === 2 ? 0.75 : 1.3, kind, id: kind === 2 ? 100 + Math.floor(rnd() * 900) : kind }); } }
    for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; p.t += dt; const dr = Math.exp(-dt * [0.7, 3, 1.1][p.kind]); p.vx *= dr; p.vz *= dr; p.vy = p.vy * dr - 9.81 * dt * (p.kind === 1 ? 0.35 : 1); p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.kind) p.s += dt * (p.kind === 1 ? 0.55 : 0.5); if (p.t > p.l || p.y < (p.floor ?? 0)) { P[i] = P[P.length - 1]; P.pop(); } }
    P.forEach((p, i) => { a.setXYZW(i, p.x, p.y, p.z, p.s); b.setXYZW(i, p.vx, p.vy, p.vz, p.id + Math.min(0.99, [0.6, 0.03, 0.12][p.kind] * (1 - p.t / p.l))); }); g.instanceCount = P.length; m.visible = P.length > 0; a.needsUpdate = b.needsUpdate = true;
  } };
}
