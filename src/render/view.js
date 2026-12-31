// Camera uniforms shared by all screen-space passes. Positions are rebuilt relative to the camera for precision.
import * as THREE from 'three';
export const VIEW = /* glsl */`
uniform sampler2D uDepth; uniform vec3 uCam,uF,uR,uU; uniform vec2 uJit,uNF,uRes; uniform float uFrame;
float linZ(float d){ return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }          // view distance along the camera axis
vec3 rayAt(vec2 uv){ vec2 n=uv*2.-1.-uJit; return uF+uR*n.x+uU*n.y; }          // * linZ = camera relative position
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float ignT(vec2 p){ return ign(p+5.588238*mod(uFrame,64.)); }
`;
export function createView() {
  const v = n => ({ value: new THREE.Vector3() });
  const U = { uDepth: { value: null }, uCam: v(), uF: v(), uR: v(), uU: v(), uJit: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2() }, uFrame: { value: 0 },
    uPrev: { value: new THREE.Matrix4() }, uCur: { value: new THREE.Matrix4() }, uDisN: { value: 0 }, uDis: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uDisV: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) } };
  return U;
}
// Screen velocity (uv) of a camera-relative point; things near a disturber are treated as moving with it.
export const VELOCITY = /* glsl */`
uniform mat4 uPrev,uCur; uniform int uDisN; uniform vec4 uDis[8],uDisV[8];
vec2 proj(mat4 m,vec4 p){ vec4 c=m*p; return c.xy/max(c.w,1e-4)*.5+.5; }
vec2 velocity(vec3 rel,bool sky){ if(sky) return proj(uCur,vec4(rel,0.))-proj(uPrev,vec4(rel,0.));
  vec3 q=rel,w=rel+uCam; for(int i=0;i<uDisN;i++){ vec3 d=w-uDis[i].xyz; if(d.y>.1&&d.y<uDis[i].w*2.+1.5&&dot(d.xz,d.xz)<uDis[i].w*uDis[i].w*1.7){ q-=uDisV[i].xyz; break; } }
  return proj(uCur,vec4(rel,1.))-proj(uPrev,vec4(q,1.)); }
`;
