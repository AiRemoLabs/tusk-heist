// Flames, sparks and smoke for every fire, one draw each for flame and smoke.
import * as THREE from 'three';
export function buildFx(X) {
  const { fires, smokes, object, updates, ctx } = X; if (!fires.length) return;
  const mk = (list, per, vert, frag, opts) => {
    const n = list.length * per, P = new Float32Array(n * 12), Q = new Float32Array(n * 12), I = []; let k = 0;
    list.forEach((s, si) => { for (let i = 0; i < per; i++, k++) for (let c = 0; c < 4; c++) { const o = (k * 4 + c) * 3; P.set([s.x, s.y, s.z], o); Q.set([[0, 1, 1, 0][c], i / per + (c > 1 ? 10 : 0), (s.k || 1) + si * 10], o); } });
    for (let i = 0; i < n; i++) I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('q', new THREE.BufferAttribute(Q, 3)); g.setIndex(I); g.computeBoundingSphere(); g.boundingSphere.radius += 12;
    const u = { uT: X.mats.uniforms.uT, uNight: X.mats.uniforms.uNight, uSun: { value: new THREE.Color() }, uWind: ctx.wind?.dir || { value: new THREE.Vector2(1, 0) } };
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, ...opts,
      vertexShader: `attribute vec3 q; varying vec2 vU; varying vec4 vI; uniform float uT; uniform vec2 uWind; float h(float n){return fract(sin(n*91.7)*4375.5);} void main(){ vec2 c=vec2(q.x,step(5.,q.y)); float id=fract(q.y+1e-4), si=floor(q.z/10.), k=q.z-si*10.; vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]); vec3 p=position; vU=c; ${vert} gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec2 vU; varying vec4 vI; uniform float uT,uNight; uniform vec3 uSun; float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);} void main(){ ${frag} }` }));
    m.layers.set(1); m.renderOrder = 5; object.add(m);
    updates.push((dt, cam) => { m.visible = list.some(s => Math.hypot(s.x - cam.x, s.z - cam.z) < 320); if (ctx.sun?.color) u.uSun.value.copy(ctx.sun.color).multiplyScalar((ctx.sun.light?.intensity ?? 3) * .09); });
  };
  mk(fires, 10, `float sp=step(.49,id); vI=vec4(id+si*.37,0.,0.,sp);
    if(sp>.5){ float l=fract(uT*.55+h(id+si)); p+=vec3(sin(uT*3.+id*40.)*.25*l+.2*sin(l*9.),.3+l*1.9,cos(uT*2.3+id*30.)*.2*l)*k; vI.y=1.-l; p+=R*(c.x-.5)*.03; p.y+=(c.y-.5)*.03; }
    else { float a=id*15.8+si; p+=vec3(cos(a),0.,sin(a))*.13*k; float H=(.95+.35*h(id+si+2.))*k; p+=R*(c.x-.5)*.62*k; p.y+=c.y*H-.03; }`,
  `if(vI.w>.5){ float a=smoothstep(1.,0.,length(vU-.5)*2.)*vI.y; gl_FragColor=vec4(vec3(9.,3.2,.6)*a,a); }
    else { vec2 u=vU; float y=u.y,t=uT*1.9+vI.x*17.; float n=vn(vec2(u.x*3.+vI.x*9.,y*2.2-t))*.6+vn(vec2(u.x*7.,y*5.-t*2.1))*.4; float x=(u.x-.5)*2.+(n-.5)*y*1.4; float w=mix(.62,.05,pow(y,.75)); float f=smoothstep(w,w*.15,abs(x))*smoothstep(1.,.35,y+(n-.5)*.9)*smoothstep(0.,.08,y); f*=smoothstep(.12,.5,n+.35*(1.-y)); vec3 c=mix(vec3(3.2,.55,.05),vec3(8.,3.6,.8),f*f*(1.-y*.6)); gl_FragColor=vec4(c*f,f*.55); }`,
  { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  mk(smokes, 16, `float l=fract(uT*.075+id+si*.31); vec2 dr=normalize(uWind+1e-4)*l*l*4.5*k; p+=vec3(dr.x+sin(uT*.5+id*20.)*.5*l,l*8.5*k+.55*k,dr.y+cos(uT*.4+id*31.)*.5*l); float s=(.35+l*2.3)*k,a=id*40.+uT*.15*(id-.5); vec2 q2=mat2(cos(a),sin(a),-sin(a),cos(a))*(c-.5); p+=(R*q2.x+vec3(0,1,0)*q2.y)*s*2.; vI=vec4(id,smoothstep(0.,.12,l)*(1.-l)*(1.-l)*1.5,1.-smoothstep(0.,.25,l),0.);`,
  `float r=length((vU-.5)*2.); float n=vn(vU*3.+vI.xx*31.+uT*.12)*.6+vn(vU*7.+vI.xx*13.-uT*.2)*.4; float a=smoothstep(1.,.1,r+(n-.5)*.9)*vI.y; vec3 c=mix(vec3(.10,.11,.12)*(1.-uNight*.85)+uSun*.55,vec3(.6,.22,.06),vI.z*uNight*.8); c*=.75+.5*n; gl_FragColor=vec4(c,a*.30);`, {});
}
