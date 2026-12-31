// Uniforms and GLSL shared by every plant material and by the water mirror.
import * as THREE from 'three';
export const U = {
  uTime: { value: 0 }, uWindDir: { value: new THREE.Vector2(0.8, 0.6) }, uWind: { value: 0.5 },
  uEye: { value: new THREE.Vector3() },            // main camera position, also during shadow and mirror passes
  uNight: { value: 0 },
  uFrame: { value: 0 },                             // dither offset, changes every frame (TAA integrates it)
  uCover: { value: null },                          // canopy cover over the world, r: 0..1
  uMirror: { value: 0 },                            // 1 while water.js renders the mirror
};
// Set by water.js round its mirror render. Plants then draw reduced models only.
export const mirror = { on: false };

export const GLSL_NOISE = /* glsl */`
float h11(float n){return fract(sin(n)*43758.5453);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm2(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vnoise(p);p=p*2.03+17.1;a*=.5;}return s;}
`;
export const GLSL_WIND = /* glsl */`
uniform float uTime; uniform vec2 uWindDir; uniform float uWind; uniform vec3 uEye;
// moving gust field, 0..1.4
float gust(vec2 p){float a=dot(p,uWindDir)*.045-uTime*.55; return .62+.38*sin(a+sin(p.x*.031+p.y*.023))+.3*sin(a*2.7+p.y*.06)*sin(uTime*.31+p.x*.02);}
`;
export const IGN = /* glsl */`
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
`;
export function mulberry(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
