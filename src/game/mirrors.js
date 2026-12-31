// The jeep's two round mirrors. From the driver's eyes their glass shows what is really behind; otherwise it is plain bright glass.
import * as THREE from 'three';
import { mirror, U } from '../world/plants/shared.js';
const SIZE = 288, at = new THREE.Vector3(), to = new THREE.Vector3(), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 0.1);
export class Mirrors {
  constructor(G) {
    this.G = G; this.turn = 0; this.shown = null; this.cam = new THREE.PerspectiveCamera(34, 1, 0.12, 420); this.cam.layers.set(0);
    this.views = [-1, 1].map(side => { const rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, samples: 2 }); return { side, rt, fresh: false, mat: new THREE.ShaderMaterial({ uniforms: { t: { value: rt.texture } }, vertexShader: 'varying vec2 q; void main(){ q=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform sampler2D t; varying vec2 q; void main(){ vec3 c=texture2D(t,vec2(1.-q.x,q.y)).rgb; float r=length(q-.5)*2.; gl_FragColor=vec4(min(c,vec3(6.))*.86*(1.-.45*smoothstep(.86,1.,r)),1.); }' }) }; });
  }
  // The jeep whose driver's eyes are the camera now.
  get jeep() { const { eyes, views, player } = this.G; return eyes?.on ? eyes.kind === 'jeep' && eyes.cars.jeep : views.kind === 'jeepdriver' && player.vehicle?.actor; }
  wear(actor, on) { actor?.mirrors?.forEach((m, i) => { m.userData.plain ??= m.material; m.material = on ? this.views[i].mat : m.userData.plain; }); }
  // Once a frame, before the main picture. At most one mirror is drawn per frame, and only when it can be seen.
  render(renderer, scene, camera) {
    const a = this.jeep || null; if (a !== this.shown) { this.wear(this.shown, false); this.wear(a, true); this.shown = a; for (const v of this.views) v.fresh = false; } if (!a?.mirrors) return;
    camera.updateMatrixWorld(); fr.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, pm.copy(camera.matrixWorld).invert())); a.root.updateMatrixWorld(true);
    const seen = this.views.filter((v, i) => { a.mirrors[i].getWorldPosition(ball.center); return fr.intersectsSphere(ball); }); if (!seen.length) return; const v = seen.find(o => !o.fresh) || (this.turn++ % 2 ? null : seen[(this.turn >> 1) % seen.length]); if (!v) return; v.fresh = true;
    const m = a.mirrors[this.views.indexOf(v)], c = this.cam; m.getWorldPosition(at); to.set(v.side * 0.16, -0.05, -1).transformDirection(m.parent.matrixWorld); c.position.copy(at).addScaledVector(to, 0.02); c.up.set(0, 1, 0).transformDirection(m.parent.matrixWorld); c.lookAt(at.add(to)); c.updateMatrixWorld();
    const old = renderer.getRenderTarget(), s = renderer.shadowMap, au = s.autoUpdate, nu = s.needsUpdate, hid = this.G.player.actor.root.visible; s.autoUpdate = s.needsUpdate = false; mirror.on = true; U.uMirror.value = 1; a.mirrors.forEach(q => { q.visible = false; });
    renderer.setRenderTarget(v.rt); renderer.clear(); renderer.render(scene, c); a.mirrors.forEach(q => { q.visible = true; }); this.G.player.actor.root.visible = hid; mirror.on = false; U.uMirror.value = 0; renderer.setRenderTarget(old); s.autoUpdate = au; s.needsUpdate = nu;
  }
}
