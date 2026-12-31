// Shared world map. Used by the terrain bake (node) and at runtime. No imports, no DOM.
// Metres. +x east, +z south, +y up. World is centred on the origin.
export const WORLD_SIZE = 2048;
export const HEIGHT_RES = 1025;      // samples per side, 2 m apart
export const WATER_LEVEL = 0;        // river and lake share one level

// Flat pads: terrain is levelled to `y` inside r, blended out to r + blend.
export const PLACES = {
  village:  { x: -315, z: 455,  r: 138, y: 9,  blend: 62 },
  farms:    { x: -90,  z: 440,  r: 95,  y: 7,  blend: 60 },
  town:     { x: 620,  z: 620,  r: 150, y: 11, blend: 90 },
  sanctuary:{ x: -520, z: -120, r: 60,  y: 24, blend: 80 },  // where herds are guided home
  glade:    { x: -430, z: -330, r: 32,  y: 38, blend: 60 },  // the dead elephant
  campA:    { x: 170,  z: -330, r: 38,  y: 42, blend: 60 },  // first poacher camp
  campB:    { x: 560,  z: -420, r: 42,  y: 70, blend: 70 },  // main depot
  viewpoint:{ x: 714.6,  z: -694.2, r: 8.5,  y: 199, blend: 16 }, // the top of the hairpin road
  grove:    { x: -60,  z: -720, r: 60,  y: 96, blend: 80 },  // the great tusker, finale
};

export const RIVER = { width: 30, depth: 3.2, ford: { x: -420, z: 196, r: 26, depth: 0.7 },
  points: [[-1024,120],[-760,190],[-560,215],[-420,196],[-200,180],[40,215],[260,262],[480,238],[660,160],[820,80]] };
export const LAKE = { x: 850, z: 60, r: 150, depth: 9 };

// Waterfall: a stream drops over a cliff into a pool that lies level with the river and joins it through a gorge.
export const FALLS = { x: -858, z: -80, top: 40, width: 7, pool: { x: -858, z: -54, r: 19, depth: 4.6 }, half: 5.5, depth: 1.7,
  stream: [[-858,-80],[-861,-94],[-858,-108],[-866,-124],[-870,-142]], channel: [[-858,-54],[-857,-28],[-852,10],[-848,50],[-839,90],[-834,125],[-822,163]] };

// The ghat road with twelve hairpin bends: thirteen level-set legs one above the other, joined by half circles.
export const HAIRPINS = (() => {
  const bends = 12, R = 10, x0 = 625, z0 = -460, a = 15 * Math.PI / 180, u = [Math.sin(a), -Math.cos(a)], r = [Math.cos(a), Math.sin(a)], reach = [39, 34, 40, 36, 32, 38, 40, 35, 39, 33, 37, 40], pts = [[599,-422],[592,-436],[590,-450],[594,-462]], marks = [];
  const at = (s, h) => { h += 2.4 * Math.sin(s / 24) + 1.2 * Math.cos(s / 13); return [+(x0 + u[0] * h + r[0] * s).toFixed(2), +(z0 + u[1] * h + r[1] * s).toFixed(2)]; }; let s0 = -20;
  for (let k = 0; k <= bends; k++) { const dir = k % 2 ? -1 : 1, s1 = k < bends ? dir * reach[k] : 14, n = Math.max(2, Math.round(Math.abs(s1 - s0) / 9)); for (let i = 0; i <= n; i++) pts.push(at(s0 + (s1 - s0) * i / n, k * R * 2)); if (k === bends) break;
    for (let i = 1; i < 8; i++) { const t = i / 8 * Math.PI; pts.push(at(s1 + dir * R * Math.sin(t), k * R * 2 + R * (1 - Math.cos(t)))); if (i === 4) marks.push(pts.at(-1)); } s0 = s1; }
  pts.push([714.6, -694.2]); return { points: pts, bends: marks, dir: marks.map((_, k) => k % 2 ? -1 : 1), right: r, up: u };
})();

// The village stands on a street plan of its own: u metres along the main road from the crossroads, v metres to the left of it.
export const villageAt = (u, v) => [+(-300 + 0.8192 * u + 0.5736 * v).toFixed(2), +(450 + 0.5736 * u - 0.8192 * v).toFixed(2)];

// Roads: terrain is graded along these. kind: 'tar' or 'dirt'.
export const ROADS = [
  { id: 'main', kind: 'tar',  width: 7,   points: [[-300,450],villageAt(60, 0),villageAt(118, 0),[-60,560],[140,600],[330,640],[480,625],[620,620]] },
  { id: 'north', kind: 'dirt', width: 6,  points: [[-300,450],villageAt(-24, 11),villageAt(-48, 9),villageAt(-61, 30),villageAt(-50, 55),villageAt(-63, 83),villageAt(-32, 112),[-218,312],[-204,256],[-200,216],[-200,180],[-200,144],[-190,100],[-230,0],[-330,-70],[-430,-110],[-520,-120]] },
  { id: 'glade', kind: 'dirt', width: 3.5, points: [[-520,-120],[-530,-210],[-490,-290],[-430,-330]] },
  { id: 'ghat', kind: 'tar',  width: 6,   points: [[-190,100],[-90,40],[30,-10],[60,-110],[-10,-190],[60,-270],[170,-330]] },
  { id: 'depot', kind: 'dirt', width: 5,  points: [[170,-330],[290,-300],[360,-370],[450,-360],[560,-420]] },
  { id: 'grove', kind: 'dirt', width: 4,  points: [[170,-330],[120,-430],[20,-490],[60,-590],[-60,-720]] },
  // Forest tracks for the player. They join the roads above into loops; `trail` keeps mission traffic off them.
  { id: 'ridgeTrail', kind: 'dirt', trail: true, width: 3.2, points: [[-480,-345],[-493,-389],[-490,-434],[-478,-486],[-463,-531],[-439,-569],[-419,-611],[-393,-650],[-359,-682],[-322,-715],[-288,-715],[-265,-724],[-255,-752],[-251,-773],[-222,-793],[-174,-799],[-133,-801],[-107,-794],[-100,-760]] },
  { id: 'linkTrail', kind: 'dirt', trail: true, width: 3.2, points: [[-277,-39],[-240,-32],[-205,-35],[-156,-38],[-124,-69],[-110,-110],[-78,-151],[-44,-191],[-12,-221],[21,-238]] },
  { id: 'valleyTrail', kind: 'dirt', trail: true, width: 3.2, points: [[30,-10],[64,-12],[106,-26],[137,-59],[158,-108],[180,-147],[224,-174],[264,-198],[291,-232],[297,-266],[290,-300]] },
  { id: 'northTrail', kind: 'dirt', trail: true, width: 3.2, points: [[117,-433],[154,-461],[201,-486],[234,-519],[251,-550],[270,-590],[308,-584],[335,-564],[356,-548],[386,-535],[430,-546],[471,-560],[512,-543],[534,-505],[510,-464],[497,-426],[502,-384]] },
  { id: 'riverTrail', kind: 'dirt', trail: true, width: 3.2, points: [[-190,100],[-230,121],[-277,121],[-329,122],[-372,117],[-392,88],[-375,64],[-346,38],[-344,-9],[-362,-52],[-379,-93]] },
  { id: 'lakeTrail', kind: 'dirt', trail: true, width: 3.2, points: [[224,-174],[255,-150],[254,-111],[228,-75],[206,-26],[192,19],[182,67],[206,101],[245,127],[293,150],[339,155],[391,149],[430,124],[468,87],[504,60],[528,48],[553,18],[576,-23],[602,-68],[606,-107],[583,-150],[548,-179],[520,-216],[492,-260],[460,-278],[436,-293],[407,-294],[367,-313],[329,-337]] },
  { id: 'fallsTrail', kind: 'dirt', trail: true, width: 3.4, points: [[-520,-120],[-580,-75],[-640,-20],[-690,20],[-740,52],[-790,66],[-818,48],[-829,15],[-832,-20],[-833,-37]] },
  // Twelve hairpins up to the viewpoint, tarred. It starts in the depot yard, `join` metres from the nearest road.
  { id: 'hairpin', kind: 'tar', trail: true, stacked: true, join: 45, width: 6.6, points: HAIRPINS.points },
  // Streets of the village: winding lanes and four straight ones, wide enough for two jeeps, and off limits to mission traffic like the tracks.
  // The winding street through the middle is the start of `north`.
  ...[['southStreet', [0, 0], [0, -62], [0, -141]], ['crossStreet', [0, -62], [75, -62], [95, -62]], ['hillStreet', [-50, 55], [0, 55], [75, 55]], ['eastStreet', [75, 55], [75, 0], [75, -62]],
    ['windingStreet', [-44, 8], [-60, -6], [-78, -22], [-105, -10], [-138, -20]], ['westRound', [-63, 83], [-100, 72], [-125, 38], [-138, -20], [-130, -58], [-88, -85]], ['southWinding', [-78, -22], [-70, -55], [-88, -85], [-62, -118], [-22, -130], [0, -141]],
    ['southEastLane', [95, -62], [98, -95], [62, -118], [25, -110], [0, -118]], ['northEastLane', [-32, 112], [10, 104], [50, 100], [80, 82], [75, 55]]].map(([id, ...p]) => ({ id, kind: 'dirt', trail: true, lane: true, width: 6, points: p.map(([u, v]) => villageAt(u, v)) })),
  // The long way from the village to the market: south through the open country, over a low hill and into the town from the east.
  { id: 'southRoad', kind: 'tar', trail: true, width: 7, points: [villageAt(0, -141), [-392,608],[-382,660],[-342,720],[-282,775],[-210,825],[-120,865],[-20,870],[70,830],[150,790],[230,780],[310,815],[385,872],[470,893],[552,862],[622,802],[700,764],[772,735],[818,692],[820,648],[790,623],[738,620]] },
];
// Town streets: a loop with rounded corners, crossed by the main road and one side street. The pad is flat, so the terrain is not graded for
// them. Drawn by buildings/town.js and the map, and used by the player's route. bend = corner radius of the loop (centre line), turn = kerb radius at junctions.
export const TOWN_GRID = { x: [535, 620, 705], z: [562, 620, 678], w: 8.6, bend: 20, turn: 7, east: 738 };
export const STREETS = (() => {
  const { x: [xa, xb, xc], z: [za, zb, zc], bend: R, w, east } = TOWN_GRID, line = (a, b) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)); return Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); };
  const quarter = (sx, sz) => { // from a side street (x) round the corner to a cross street (z)
    const x0 = sx < 0 ? xa : xc, z0 = sz < 0 ? za : zc, cx = x0 - sx * R, cz = z0 - sz * R, arc = Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI / 2; return [cx + sx * R * Math.cos(a), cz + sz * R * Math.sin(a)]; });
    return [...line([x0, zb], arc[0]), ...arc.slice(1, -1), ...line(arc[8], [xb, z0])];
  };
  const street = (id, points) => ({ id, kind: 'tar', trail: true, street: true, width: w, points });
  return [street('townNW', quarter(-1, -1)), street('townNE', quarter(1, -1)), street('townSE', quarter(1, 1)), street('townSW', quarter(-1, 1)), street('townCross', line([xb, za], [xb, zc])), street('townEast', line([xb, zb], [east, zb]))];
})();
export const BRIDGE = { x: -200, z: 180, length: 48, width: 6.5, y: 5 };   // deck height; road 'north' crosses here, running along z

// Catmull-Rom resample. Every consumer must use this so roads line up everywhere.
export function samplePath(points, step = 4) {
  const out = [], P = i => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i < points.length - 1; i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
    const n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)));
    }
  }
  out.push(points[points.length - 1].slice());
  return out;
}
// Nearest point on a sampled path: { d, i, t, x, z }
export function nearestOnPath(path, x, z) {
  let best = { d: Infinity, i: 0, t: 0, x: 0, z: 0 };
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { d, i, t, x: px, z: pz };
  }
  return best;
}
export function rng(seed = 1) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
