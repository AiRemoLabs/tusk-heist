// Loads the downloaded jeep, bike and people (see docs/CREDITS.md). Call loadModels() once before creating actors.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
export const M = {};
export async function loadModels(base = 'models/') {
  const l = new GLTFLoader();
  await Promise.all(['officer', 'officer_light', 'mundu', 'mundu_light', 'jeep', 'bike', 'saree', 'elder', 'salwar', 'young', 'mundu_man', 'kurta'].map(async id => {
    const g = await l.loadAsync(`${base}${id}.glb`), parts = {}; g.scene.updateMatrixWorld(true);
    g.scene.traverse(o => { if (o.isMesh) { o.geometry.applyMatrix4(o.matrixWorld); parts[o.name] = { geo: o.geometry, mat: o.material, joints: o.userData.joints }; } }); M[id] = parts;
  }));
}
// "#rrggbb" to linear, the way the models' colours were chosen.
export const lin = s => { const n = parseInt(s.slice(1), 16), l = v => (v / 255) ** 2.2; return [l(n >> 16), l((n >> 8) & 255), l(n & 255)]; };
