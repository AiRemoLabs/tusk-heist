// Hand-held items. Local space: +z along the barrel, y up, origin where the butt meets the shoulder (rifle) or in the grip (pistol, torch).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { loft, box, cyl, solid, finish } from './hard.js';
const v = (x, y, z) => new THREE.Vector3(x, y, z), q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const cache = {};
function geo(kind) {
  return cache[kind] ||= (() => {
    const g = [];
    if (kind === 'rifle') {
      // stock: profile rings along z [z, y, halfWidth, halfHeight]
      g.push(solid(loft([[0, -.055, .019, .062], [.02, -.052, .021, .062], [.14, -.043, .020, .046], [.22, -.036, .017, .028], [.27, -.040, .0165, .025], [.31, -.026, .021, .030], [.36, -.018, .024, .030], [.50, -.016, .023, .026], [.68, -.012, .020, .021], [.80, -.010, .016, .016], [.815, -.010, .010, .010]], 14, 2.6), 'wood'));
      g.push(solid(loft([[-.012, -.055, .017, .058], [0.001, -.055, .0195, .0625]], 14, 2.6), 'rubber'));
      g.push(solid(cyl(.0145, .0145, .26, 14).rotateX(Math.PI / 2).translate(0, .012, .42), 'steel'), solid(cyl(.0085, .0125, .50, 12).rotateX(Math.PI / 2).translate(0, .012, .79), 'steel'), solid(cyl(.0095, .0095, .02, 12).rotateX(Math.PI / 2).translate(0, .012, 1.03), 'steel'));
      g.push(solid(cyl(.0045, .0045, .055, 8).rotateZ(1.25).translate(-.03, .004, .335), 'steel'), solid(new THREE.SphereGeometry(.0095, 10, 8).translate(-.056, -.005, .335), 'steel'), solid(new THREE.TorusGeometry(.024, .0028, 6, 16, Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI).translate(0, -.046, .335), 'steel'), solid(box(.004, .022, .006, .001).translate(0, -.056, .333), 'steel'), solid(box(.022, .024, .075, .004).translate(0, -.052, .405), 'steel'));
      g.push(solid(cyl(.0125, .0125, .20, 14).rotateX(Math.PI / 2).translate(0, .052, .41), 'black'), solid(cyl(.0185, .0135, .05, 14).rotateX(Math.PI / 2).translate(0, .052, .535), 'black'), solid(cyl(.0165, .0165, .045, 14).rotateX(Math.PI / 2).translate(0, .052, .295), 'black'), solid(box(.018, .026, .016, .002).translate(0, .034, .37), 'black'), solid(box(.018, .026, .016, .002).translate(0, .034, .47), 'black'), solid(box(.003, .014, .012, .001).translate(0, .028, 1.02), 'black'));
      const c = new THREE.CatmullRomCurve3([v(0, -.095, .08), v(.004, -.14, .25), v(-.004, -.15, .48), v(0, -.04, .74)]); g.push(solid(new THREE.TubeGeometry(c, 24, .004, 4).scale(2.2, 1, 1), 'leather'));
    } else if (kind === 'pistol') {
      g.push(solid(box(.026, .03, .19, .004).translate(0, .046, .055), 'black'), solid(box(.024, .022, .15, .003).translate(0, .024, .06), 'steel'), solid(box(.026, .105, .042, .006).rotateX(.22).translate(0, -.025, -.012), 'rubber'), solid(cyl(.0065, .0065, .012, 10).rotateX(Math.PI / 2).translate(0, .048, .153), 'steel'), solid(new THREE.TorusGeometry(.018, .0025, 6, 14, Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI).translate(0, .013, .045), 'black'), solid(box(.003, .007, .006, .001).translate(0, .064, .142), 'black'), solid(box(.012, .007, .006, .001).translate(0, .064, -.03), 'black'));
    } else {
      g.push(solid(cyl(.0165, .0165, .17, 16).rotateX(Math.PI / 2).translate(0, 0, .03), 'black'), solid(cyl(.032, .019, .05, 18).rotateX(Math.PI / 2).translate(0, 0, .14), 'black'), solid(cyl(.033, .033, .018, 18).rotateX(Math.PI / 2).translate(0, 0, .172), 'steel'), solid(new THREE.CircleGeometry(.029, 18).translate(0, 0, .1825), 'lamp'));
      for (let i = 0; i < 5; i++) g.push(solid(cyl(.0178, .0178, .004, 16).rotateX(Math.PI / 2).translate(0, 0, -.03 + i * .02), 'rubber'));
    }
    return mergeGeometries(g);
  })();
}
// a hand wrapped round something at c: d = finger direction, t = thumb side; the wrist sits behind and outside the palm
function grip(c, d, t, S, curl, pole) { d.normalize(); const n = v(0, 0, 0).crossVectors(d, t).normalize().multiplyScalar(S); return { p: c.clone().addScaledVector(d, -.074).addScaledVector(n, S > 0 ? -.020 : -.034), d, t: v(0, 0, 0).crossVectors(n, d).multiplyScalar(S), pole, curl }; }
const L = .061; // wrist sits behind the palm
export function weaponMesh(kind) {
  const m = new THREE.Mesh(geo(kind), finish(kind === 'torch' ? 'torchOn' : 'tool')); m.castShadow = true;
  const o = new THREE.Group(); o.add(m);
  if (kind === 'rifle') Object.assign(o.userData, { muzzle: v(0, .012, 1.05), grips: [grip(v(.004, -.044, .56), v(-.50, .10, .86), v(.86, .10, .50), 1, 1.3, v(.35, -1, -.2)), grip(v(-.004, -.046, .262), v(.10, -.42, .90), v(0, .90, .42), -1, 1.15, v(-1, -.75, -.25))] });
  else if (kind === 'pistol') Object.assign(o.userData, { muzzle: v(0, .048, .16), grips: [{ p: v(.035, -.045, .012 - L), pole: v(.6, -1, -.2), curl: 1.1 }, { p: v(-.004, -.022, -.012 - L * 1.05), pole: v(-.6, -1, -.2), curl: 1.2 }] });
  else { Object.assign(o.userData, { muzzle: v(0, 0, .19), grips: [null, { p: v(-.01, -.01, .0 - L), pole: v(-.5, -1, -.4), curl: 1.35 }] }); }
  return o;
}
