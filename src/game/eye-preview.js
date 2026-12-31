// Settings page "Driver's view": the officer sits in a jeep or on a bike on the village road and the screen shows exactly
// what his eyes will see, while a slider raises or lowers them. The game stands still; everything is put back on closing.
import * as THREE from 'three';
const UP = new THREE.Vector3(0, 1, 0);
export const EYE_KEY = { jeep: 'eyeJeep', bike: 'eyeBike' }, EYE_RANGE = [-15, 25], EYE_REST = 5; // degrees above level
export class EyePreview {
  constructor(G, make) { this.G = G; this.make = make; this.on = false; this.cars = {}; }
  open(kind = 'jeep') {
    const { G } = this, a = G.player.actor, c = G.ctx.camera, { cam, views } = G;
    if (!this.on) {
      this.on = true; const r = a.root; r.updateMatrix();
      this.keep = { parent: r.parent, pos: r.position.clone(), quat: r.quaternion.clone(), visible: r.visible, state: { ...a.state }, vehicle: G.player.vehicle, dead: G.player.dead, swimming: G.player.swimming, at: c.position.clone(), look: c.quaternion.clone(), fov: c.fov, near: c.near, rig: { yaw: cam.yaw, pitch: cam.pitch, fov: cam.fov, first: cam.first, dist: cam.dist, idle: cam.idle, aimK: cam.aimK, shake: cam.shake }, view: { kind: views.kind, off: views.off, last: views.last }, hidden: [], hud: !!G.hud.on }; G.hud.show(false);
      const s = this.spot ??= G.nav.nearest(-300, 500, true); // whatever stands on the spot is out of sight meanwhile
      for (const o of [...G.vehicles.list.map(v => v.root), ...G.people.list.map(n => n.actor?.root)]) if (o?.visible && o !== r && Math.hypot(o.position.x - s.x, o.position.z - s.z) < 6) { o.visible = false; this.keep.hidden.push(o); }
    }
    this.kind = kind;
    for (const k of ['jeep', 'bike']) {
      if (k === kind && !this.cars[k]) this.cars[k] = this.build(k);
      if (this.cars[k]) this.cars[k].root.visible = k === kind;
    }
    const v = this.cars[kind]; G.player.vehicle = v; G.player.dead = G.player.swimming = false; a.root.visible = true; a.set({ dead: false, swim: null, act: null, cheer: false, reload: 0, look: 0 }); G.vehicles.sit(v, a); cam.shake = cam.kick = cam.aimK = 0; views.kind = ''; G.pipeline?.skipMotionBlur?.();
  }
  build(kind) {
    const { G } = this, { x, z, h } = this.spot, actor = kind === 'jeep' ? this.make.jeep({ variant: 'forest' }) : this.make.bike(), root = actor.root, y = (dx, dz) => G.ground.heightAt(x + dx, z + dz), s = Math.sin(h), c = Math.cos(h);
    root.position.set(x, y(0, 0), z); const n = new THREE.Vector3(y(-1, 0) - y(1, 0), 2, y(0, -1) - y(0, 1)).normalize(); root.quaternion.setFromUnitVectors(UP, n).multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(s, c))); G.ctx.scene.add(root); return { kind, actor, root, body: { heading: h, speed: 0 } };
  }
  update(dt) {
    const { G } = this, v = this.cars[this.kind], { cam, views } = G; v.actor.update(dt); G.player.actor.update(dt); cam.yaw = views.last = v.body.heading; views.off = 0; cam.pitch = views.rest(this.kind); views.force = 'driver'; views.eyes(dt || 1 / 60); views.force = null;
  }
  close() {
    if (!this.on) return; this.on = false; const { G, keep: k } = this, a = G.player.actor, c = G.ctx.camera; for (const n in this.cars) this.cars[n].root.visible = false; for (const o of k.hidden) o.visible = true; G.hud.show(k.hud);
    G.player.vehicle = k.vehicle; G.player.dead = k.dead; G.player.swimming = k.swimming; k.parent?.add(a.root); a.root.position.copy(k.pos); a.root.quaternion.copy(k.quat); a.root.visible = k.visible; a.set({ upright: false, ...k.state }); for (let i = 0; i < 12; i++) a.update(0.05);
    Object.assign(G.cam, k.rig); Object.assign(G.views, k.view); if (k.vehicle && G.settings.viewCar === 'driver') G.cam.pitch = G.views.rest(k.vehicle.kind);
    G.views.lens(k.view.kind); c.position.copy(k.at); c.quaternion.copy(k.look); c.fov = k.fov; c.near = k.near; c.updateProjectionMatrix(); c.updateMatrixWorld(); G.pipeline?.skipMotionBlur?.();
  }
}
