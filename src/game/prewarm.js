// Builds every actor look and compiles its shaders during loading, so nothing is made for the first time mid-play.
import * as THREE from 'three';
import { CAST, NAMED } from './people.js';
export async function prewarm(ctx, mods, render, paint) {
  const { scene, camera } = ctx, keep = [], group = new THREE.Group(); group.name = 'prewarm'; scene.add(group); let last = performance.now();
  const dir = camera.getWorldDirection(new THREE.Vector3()), side = new THREE.Vector3(-dir.z, 0, dir.x).normalize(), base = camera.position.clone().addScaledVector(dir, 9); base.y -= 1;
  const show = async (a, i) => { a.root.position.copy(base).addScaledVector(side, (i % 7 - 3) * 1.6); group.add(a.root); a.update?.(0); if (performance.now() - last > 60) { await paint(); last = performance.now(); } };
  const looks = [...Object.entries(CAST).flatMap(([role, seeds]) => seeds.map(s => [role, s])), ...NAMED], seen = new Set(); let i = 0;
  for (const [role, seed] of looks) { const h = mods.createHuman({ role, seed }); h.set({ weapon: ['rifle', 'pistol', 'torch'][i % 3], speed: 0 }); await show(h, i++); if (seen.has(role)) keep.push([h, false]); else { seen.add(role); keep.push([h, true]); } }
  for (const kind of ['cow', 'bull', 'calf', 'tusker']) { const e = mods.createElephant({ kind, seed: 1 }); await show(e, i++); keep.push([e, true]); }
  for (const v of [mods.createJeep({ variant: 'forest' }), mods.createJeep({ variant: 'poacher' }), mods.createBike()]) { await show(v, i++); keep.push([v, true]); }
  render(); render(); // uploads geometry and compiles programs
  for (const [a, stay] of keep) if (!stay) { a.root.removeFromParent(); a.dispose(); }
  group.visible = false; // the rest stay alive so their programs are not released
}
