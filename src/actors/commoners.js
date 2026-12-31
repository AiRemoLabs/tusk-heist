// Villagers and townspeople: which body each one has, and the colours of their clothes and skin.
import * as THREE from 'three';
import { M, lin } from './models.js';
// key = the cloth colour painted in the texture; it is replaced by top (above y metres) and low (below)
export const COMMON = {
  saree: { key: '#1c7a38', r: .3, y: 0 }, salwar: { key: '#4a9a98', r: .3, y: 0 }, young: { key: '#b03a78', r: .17, y: 0 },
  mundu_man: { key: '#d8d8d6', r: .05, y: .815 }, kurta: { key: '#d6ccb8', r: .055, y: .50 }, elder: { key: '#d4d2cc', r: .045, y: 0 },
};
const TONE = ['#ffffff', '#ead6c8', '#d6bba9', '#c4a592']; // multiplies everything that is not cloth
const W = (model, size, top, low, tone) => ({ model, size, top, low, tone: TONE[tone] });
const WOMEN = [W('saree', .92, '#7a2338', 0, 2), W('salwar', .91, 0, 0, 2), W('saree', .90, '#8a4a16', 0, 3), W('elder', .86, 0, 0, 1), W('salwar', .93, '#7a3f6a', 0, 3), W('saree', .93, 0, 0, 1), W('young', .92, '#3f6f8a', 0, 2), W('saree', .91, '#2a4a80', 0, 2), W('elder', .87, '#c8d0dc', 0, 2), W('young', .91, 0, 0, 1)];
const MEN = [W('mundu_man', .96, '#8fa9c4', '#e6e2d6', 2), W('mundu_man', .98, '#c9b07a', '#e9e4d8', 3), W('kurta', .97, 0, 0, 1), W('mundu_man', .95, 0, 0, 1), W('kurta', .98, '#8c4a38', '#d8d0bf', 3), W('mundu_man', .97, '#7f9a78', '#55637c', 2), W('kurta', .96, '#5f7488', '#e2ddd0', 2), W('mundu_man', .97, '#a4584a', '#ece7dc', 2)];
const FIXED = { villager9: W('elder', .87, 0, 0, 1), villager8: W('mundu_man', .97, 0, 0, 2), towns8: W('kurta', .97, '#6f8296', '#e2ddd0', 2) }; // Ammini, Kelu, Suku
export function commonLook(role, seed, woman) { const l = woman ? WOMEN : MEN; return FIXED[role + seed] || l[(seed * 3 + (role === 'towns' ? 1 : 0)) % l.length]; }
const mats = new Map();
export function commonMaterial(o) {
  const id = [o.model, o.top, o.low, o.tone].join(); let m = mats.get(id); if (m) return m; const c = COMMON[o.model], vec = h => new THREE.Vector3(...lin(h));
  m = M[o.model].full.mat.clone(); m.roughness = .82; m.metalness = 0; if (m.map) m.map.anisotropy = 8;
  const u = { uKey: { value: vec(c.key) }, uTop: { value: vec(o.top || c.key) }, uLow: { value: vec(o.low || o.top || c.key) }, uTone: { value: vec(o.tone) }, uCl: { value: new THREE.Vector2(c.r, c.y) } };
  m.customProgramCacheKey = () => 'commoner'; m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRestY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRestY=position.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRestY; uniform vec3 uKey,uTop,uLow,uTone; uniform vec2 uCl;').replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 c=diffuseColor.rgb; float sm=dot(c,vec3(1.)), ks=dot(uKey,vec3(1.)); vec3 ch=c/max(sm,1e-3)-1./3., kc=uKey/ks-1./3.; float cl=length(ch); // strong colours are matched by hue, whites by nearness
        float cloth=(uCl.x>.2?smoothstep(.72,.90,dot(ch,kc)/max(cl*length(kc),1e-4))*smoothstep(.03,.08,cl):smoothstep(uCl.x,uCl.x*.55,distance(ch,kc)))*smoothstep(1.50,1.46,vRestY)*smoothstep(.006,.03,sm);
        vec3 to=mix(uLow,uTop,smoothstep(uCl.y-.004,uCl.y+.004,vRestY))*sm/ks; diffuseColor.rgb=mix(c*uTone,to,cloth); }`);
  }; mats.set(id, m); return m;
}
