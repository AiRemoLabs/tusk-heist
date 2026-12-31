// Shaded relief map drawn once from the terrain, used by the minimap and the full map.
const S = 768, W = 2048;
export function createMap(G) {
  const { terrain, layout } = G.ctx, base = document.createElement('canvas'); base.width = base.height = S; const c = base.getContext('2d'), im = c.createImageData(S, S), H = new Float32Array(S * S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) H[j * S + i] = terrain.heightAt((i + 0.5) / S * W - 1024, (j + 0.5) / S * W - 1024);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const h = H[j * S + i], hx = H[j * S + Math.min(S - 1, i + 1)] - h, hz = H[Math.min(S - 1, j + 1) * S + i] - h, sh = Math.max(0.35, Math.min(1.5, 0.95 + (hx + hz) * 0.11)), k = (j * S + i) * 4, t = Math.min(1, Math.max(0, h) / 260); let r = 74 + t * 62, g = 86 + t * 34, b = 56 + t * 46; if (Math.floor(h / 25) !== Math.floor((h + hx) / 25) || Math.floor(h / 25) !== Math.floor((h + hz) / 25)) { r *= 0.86; g *= 0.86; b *= 0.86; }
    if (h < 0) { r = 62; g = 92 + Math.max(-9, h) * 2; b = 104 + Math.max(-9, h) * 2; im.data.set([r, g, b, 255], k); } else im.data.set([r * sh, g * sh, b * sh, 255], k);
  }
  c.putImageData(im, 0, 0); const X = v => (v + 1024) / W * S;
  c.lineCap = c.lineJoin = 'round'; for (const pass of [0, 1]) for (const r of [...layout.ROADS, ...layout.STREETS]) { c.beginPath(); for (const [x, z] of r.street ? r.points : layout.samplePath(r.points, 10)) c.lineTo(X(x), X(z)); c.lineWidth = (r.street ? 2.6 : r.kind === 'tar' ? 3.4 : 2.2) + (pass ? 0 : 1.6); c.strokeStyle = pass ? (r.kind === 'tar' ? '#e6dcc4' : '#c99b6a') : 'rgba(20,18,10,.55)'; c.stroke(); }
  const names = { village: 'Thekkumala', farms: 'Farms', town: 'Karimpuzha', sanctuary: 'Sanctuary', glade: 'The glade', campA: 'Ridge camp', campB: 'The depot', grove: 'The old grove', viewpoint: 'Hairpin viewpoint' };
  const map = {
    base,
    draw(x, cx, cz, scale, rot, size, full) { // canvas ctx, centre in world, px per metre, rotation, canvas size
      x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#20281c'; x.fillRect(0, 0, size, size); x.translate(size / 2, size / 2); x.rotate(rot); x.scale(scale, scale); x.translate(-cx, -cz); x.imageSmoothingQuality = 'high'; x.drawImage(base, -1024, -1024, W, W);
      const dot = (px, pz, r, col, ring) => { x.beginPath(); x.arc(px, pz, r / scale, 0, 7); x.fillStyle = col; x.fill(); if (ring) { x.lineWidth = 1.5 / scale; x.strokeStyle = 'rgba(10,10,6,.8)'; x.stroke(); } }, u = full ? 1.5 : 1.9, p = G.player;
      const route = G.missions?.route; if (route) { // solid along roads, dashed through the forest
        x.lineCap = x.lineJoin = 'round'; for (const pass of [0, 1]) for (let i = 1; i < route.length;) { const wild = !(route[i].road && route[i - 1].road); x.beginPath(); x.moveTo(route[i - 1].x, route[i - 1].z); while (i < route.length && wild === !(route[i].road && route[i - 1].road)) { x.lineTo(route[i].x, route[i].z); i++; } x.setLineDash(wild ? [7 * u / scale, 6 * u / scale] : []); x.lineWidth = (pass ? 3.4 : 5.8) * u / scale; x.strokeStyle = pass ? '#ffb54d' : 'rgba(20,14,4,.75)'; x.stroke(); }
        x.setLineDash([]); x.lineCap = 'butt';
      }
      for (const v of G.vehicles.list) if (v.owner === 'player' && v !== p.vehicle) dot(v.root.position.x, v.root.position.z, 3.6 * u, '#9fc3b4', 1); else if (v.ai && v.owner !== 'player') dot(v.root.position.x, v.root.position.z, 4 * u, '#d8583a', 1);
      for (const e of G.herd.all) if (!e.dead && e.herd.marker) dot(e.pos.x, e.pos.z, (e.calf ? 2.4 : 3.8) * u, e.stress > 0.65 ? '#e0684a' : '#f3ead8', 1);
      for (const n of G.people.list) if (n.hostile && !n.down && !n.arrested && !n.seated && (n.state === 'fight' || n.spotted)) dot(n.pos.x, n.pos.z, 3 * u, '#d8583a', 1);
      const t = G.missions?.target; if (t) { x.save(); x.translate(t.x, t.z); if (t.r > 14) { x.beginPath(); x.arc(0, 0, t.r, 0, 7); x.fillStyle = 'rgba(232,165,75,.2)'; x.fill(); } x.rotate(-rot + Math.PI / 4); const s = 8.5 * u / scale; x.fillStyle = '#e8a54b'; x.strokeStyle = 'rgba(10,10,6,.8)'; x.lineWidth = 1.5 / scale; x.fillRect(-s / 2, -s / 2, s, s); x.strokeRect(-s / 2, -s / 2, s, s); x.restore(); }
      x.save(); x.translate(p.where.x, p.where.z); x.rotate(Math.PI - (p.vehicle ? p.vehicle.body.heading : p.heading)); const s = 6.5 * u / scale; x.beginPath(); x.moveTo(0, -s * 1.25); x.lineTo(s * 0.8, s); x.lineTo(0, s * 0.55); x.lineTo(-s * 0.8, s); x.closePath(); x.fillStyle = '#fff'; x.strokeStyle = '#17160f'; x.lineWidth = 1.5 / scale; x.fill(); x.stroke(); x.restore();
      if (full) { x.font = `700 ${23 / scale}px Manjari,system-ui,sans-serif`; x.textAlign = 'center'; x.lineWidth = 5 / scale; x.strokeStyle = 'rgba(15,16,10,.75)'; x.fillStyle = '#f3ead8'; for (const [k, q] of Object.entries(layout.PLACES)) { if (!G.known.has(k)) continue; const z = q.z - (k === 'town' ? 82 : 26); x.strokeText(names[k], q.x, z); x.fillText(names[k], q.x, z); // the town's name goes above its streets
        } x.strokeText('Ford', layout.RIVER.ford.x, layout.RIVER.ford.z + 40); x.fillText('Ford', layout.RIVER.ford.x, layout.RIVER.ford.z + 40); x.strokeText('Waterfall', layout.FALLS.x, layout.FALLS.z - 24); x.fillText('Waterfall', layout.FALLS.x, layout.FALLS.z - 24); }
    },
  };
  return map;
}
