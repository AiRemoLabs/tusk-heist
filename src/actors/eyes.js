// Seen through his own eyes the officer keeps his whole body: only the head, the neck and the collar are left out, because
// the camera is where they are. Shadows use another material and stay whole. Set by game/views.js.
export const EYES = { value: 0 };
const COLLAR = 1.455; // metres above the ground in the standing model: everything of the trunk above it goes with the head
// Added to every material the officer wears (bones 0-3 are hips, spine, chest and head).
export function eyesOnly(s) {
  s.uniforms.uEyes = EYES;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vHead; uniform float uEyes;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHead=vec2(0.);\n#ifdef USE_SKINNING\nvHead=vec2(dot(skinWeight,vec4(equal(skinIndex,vec4(3.)))),abs(position.x)<.13?position.y:0.);\n#endif');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vHead; uniform float uEyes;').replace('#include <color_fragment>', `if(uEyes>.5&&(vHead.x>.4||vHead.y>${COLLAR})) discard;\n#include <color_fragment>`);
}
