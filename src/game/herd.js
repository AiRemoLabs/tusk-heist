// Elephants. They feel pressure from noise, light and nearness and move away from it as a herd,
// led by the matriarch. Too much pressure, a collision or a hurt calf turns fear into a charge.
import * as THREE from 'three';
import { clamp, damp, wrap, turnTo, dist, smooth, lerp } from './util.js';

const TREE_GIVE = 0.55; // elephants shoulder through the outer part of trees
export class Herds {
  constructor(G, make) { this.G = G; this.make = make; this.all = []; this.herds = []; this.seed = 1; }
  spawn(id, x, z, kinds, opt = {}) {
    const h = { id, list: [], drive: { x: 0, z: 0 }, trail: opt.trail || null, wp: 0, lure: opt.lure || null, goal: opt.goal || null, calm: opt.calm ?? 1, wander: opt.wander ?? 6, stress: 0, passive: !!opt.passive, marker: opt.marker !== false, tint: opt.tint, pace: opt.pace || 0, t: 0 };
    kinds.forEach((kind, i) => {
      const a = i * 2.4, r = i ? 3 + i * 1.7 : 0, s = this.G.ground.free(x + Math.cos(a) * r, z + Math.sin(a) * r, 1.4), actor = this.make({ kind, seed: this.seed++ });
      const e = { herd: h, i, kind, actor, pos: actor.root.position, heading: opt.heading ?? Math.random() * 6.28, speed: 0, want: 0, wantH: 0, fear: 0, stress: 0.08, health: kind === 'tusker' ? 320 : kind === 'calf' ? 70 : 140, dead: false, state: 'calm', t: 0, think: i * 0.03, push: { x: 0, z: 0 }, r: actor.radius, h: actor.height, calf: kind === 'calf', stuck: 0, ghost: 0, call: 5 + Math.random() * 14, side: ((i * 2.39996) % 6.283), graze: 0, y: 0, hitCool: 0, step: 0 };
      e.max = e.health; e.wantH = e.heading; e.pos.set(s.x, this.G.ground.heightAt(s.x, s.z, 0), s.z); actor.root.rotation.y = e.heading; this.G.ctx.scene.add(actor.root); h.list.push(e); this.all.push(e);
    });
    this.herds.push(h); return h;
  }
  remove(h) { for (const e of h.list) { e.actor.dispose(); e.actor.root.removeFromParent(); } this.all = this.all.filter(e => e.herd !== h); this.herds = this.herds.filter(o => o !== h); }
  clear() { for (const h of [...this.herds]) this.remove(h); }
  centre(h) { let x = 0, z = 0, n = 0; for (const e of h.list) if (!e.dead) { x += e.pos.x; z += e.pos.z; n++; } return n ? { x: x / n, z: z / n } : { x: 0, z: 0 }; }
  leader(h) { return h.list.find(e => !e.dead && !e.calf) || h.list.find(e => !e.dead); }
  // Fraction of living members within r of a place.
  arrived(h, p, r) { const L = h.list.filter(e => !e.dead); return L.length ? L.filter(e => dist(e.pos, p) < r).length / L.length : 0; }

  // Sum of everything this elephant wants to get away from.
  sense(e, dt) {
    const { G } = this, p = G.player, x = e.pos.x, z = e.pos.z; let px = 0, pz = 0, fear = 0, src = null, best = 0;
    const add = (sx, sz, r, k, who) => { const dx = x - sx, dz = z - sz, d = Math.hypot(dx, dz) || 0.1; if (d > r) return; const f = k * (1 - d / r); px += dx / d * f; pz += dz / d * f; fear += f; if (f > best) { best = f; src = who; } };
    if (!p.dead) { const w = p.where; if (p.vehicle) { const b = p.vehicle.body, sp = Math.abs(b.speed); add(w.x, w.z, 40, 0.55 + Math.min(0.4, sp * 0.03) + (b.input.throttle ? 0.12 : 0), p); } else add(w.x, w.z, p.crouch ? 9 : 19, p.crouch ? 0.25 : p.speed > 5 ? 0.75 : 0.5, p); }
    for (const l of G.lightCones) { const dx = x - l.x, dz = z - l.z, d = Math.hypot(dx, dz); if (d < l.r && (dx * l.dx + dz * l.dz) / (d || 1) > l.cos) add(l.x, l.z, l.r, 0.42 * G.ctx.sun.night, p); }
    for (const v of G.vehicles.list) if (v.ai && v.body.driven) add(v.body.pos.x, v.body.pos.z, 34, 0.7, v);
    for (const o of G.people.list) if (o.hostile && !o.down && !o.seated && !o.surrendered) add(o.pos.x, o.pos.z, 16, 0.4, o);
    for (const n of G.noises) {
      if (n.kind === 'engine' || n.kind === 'step') continue; const k = { horn: 0.85, shout: 0.55, flare: 0.95, cracker: 1.25, shot: 1.5 }[n.kind] || 0; add(n.x, n.z, n.r, k, n.by || p);
      if (n.kind === 'shot' && Math.hypot(x - n.x, z - n.z) < n.r * 0.6) e.stress = Math.min(1, e.stress + dt * 0.55);
    }
    e.push.x = px; e.push.z = pz; e.fear = fear; if (src && best > 0.3) e.threat = src; return fear;
  }
  update(dt) {
    for (const h of this.herds) this.herdUpdate(h, dt);
    for (const e of this.all) this.elephantUpdate(e, dt);
    // Bodies push each other apart.
    const A = this.all;
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) { const a = A[i], b = A[j]; if (a.dead || b.dead) continue; const dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z, d = Math.hypot(dx, dz), pen = (a.r + b.r) * 1.02 - d; if (pen > 0 && d > 0.01) { const w = a.calf === b.calf ? 0.5 : a.calf ? 0.9 : 0.1, s = Math.min(pen, 2.5 * dt); a.pos.x += dx / d * s * w; a.pos.z += dz / d * s * w; b.pos.x -= dx / d * s * (1 - w); b.pos.z -= dz / d * s * (1 - w); } }
  }
  herdUpdate(h, dt) {
    const L = h.list.filter(e => !e.dead); if (!L.length) return; h.t += dt; let px = 0, pz = 0, st = 0; for (const e of L) { px += e.push.x; pz += e.push.z; st += e.stress; } px /= L.length; pz /= L.length; h.stress = st / L.length;
    const d = h.drive, m = Math.hypot(px, pz); d.x += (px * 1.5 - d.x) * (m > 0.05 ? 1 - Math.exp(-1.3 * dt) : 1 - Math.exp(-0.14 * dt)); d.z += (pz * 1.5 - d.z) * (m > 0.05 ? 1 - Math.exp(-1.3 * dt) : 1 - Math.exp(-0.14 * dt));
    h.quiet = m > 0.08 ? 0 : (h.quiet || 0) + dt;
    if (h.trail) { const c = this.centre(h); while (h.wp < h.trail.length - 1) { const w = h.trail[h.wp], n = h.trail[h.wp + 1], dx = n[0] - w[0], dz = n[1] - w[1]; if (Math.hypot(c.x - w[0], c.z - w[1]) < 24 || (c.x - w[0]) * dx + (c.z - w[1]) * dz > 0 && Math.hypot(c.x - w[0], c.z - w[1]) < 70) h.wp++; else break; } }
  }
  // Old elephant paths lead to the ford, so a pushed herd bends towards them when the push roughly agrees.
  heading(e, h) {
    const c = e.pos, dr = h.drive, dm = Math.hypot(dr.x, dr.z); let x = dr.x, z = dr.z; const w = h.trail?.[h.wp];
    if (w) { let tx = w[0] - c.x, tz = w[1] - c.z; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L; const agree = dm > 0.01 ? (tx * dr.x + tz * dr.z) / dm : 0; if (h.free) { x += tx * 1.7; z += tz * 1.7; } else if (dm > 0.12 && agree > -0.35) { const k = dm * (0.7 + agree * 0.8); x += tx * k; z += tz * k; } }
    return { x, z, m: dm };
  }
  // Picks the clearest of several directions near the wanted one.
  steer(e, wantH) {
    const { ground, ctx } = this.G, x = e.pos.x, z = e.pos.z, y0 = ground.heightAt(x, z, 0), d0 = Math.max(0, -y0); let best = wantH, bs = -1e9;
    for (let k = 0; k < 13; k++) {
      const off = (k + 1 >> 1) * 0.3 * (k & 1 ? 1 : -1), a = wantH + off, s = Math.sin(a), c = Math.cos(a); let score = Math.cos(off) * 1.5 - Math.abs(wrap(a - e.heading)) * 0.12;
      for (const L of [5, 11, 20]) {
        const nx = x + s * L, nz = z + c * L, y = ground.heightAt(nx, nz, 0), sl = Math.abs(y - y0) / L, w = L === 5 ? 1.3 : L === 11 ? 1 : 0.55, dep = -y;
        if (sl > 0.45) score -= (sl - 0.45) * 5 * w; if (dep > 1.35) score -= clamp((dep - Math.max(1.35, d0)) * 2.2, d0 > 1.35 ? -0.5 : 0.8, 3) * w; if (Math.abs(nx) > 960 || Math.abs(nz) > 960) score -= 3;
        ctx.colliders.query(nx, nz, e.r + 0.8, o => { if (o.tag !== 'tree' && o.tag !== 'fence') score -= 1.6 * w; else if (o.tag === 'tree' && o.r > 0.3 && Math.hypot(nx - o.x, nz - o.z) < o.r + e.r) score -= 0.35 * w; });
        for (const f of this.G.avoid) if (!e.herd.free && Math.hypot(nx - f.x, nz - f.z) < f.r) score -= 1.1 * w;
      }
      if (score > bs) { bs = score; best = a; }
    }
    return best;
  }
  elephantUpdate(e, dt) {
    const { G } = this, h = e.herd; if (e.dead) { e.actor.update(G.visual ? dt : 0); return; }
    e.t += dt; e.hitCool = Math.max(0, e.hitCool - dt); const fear = this.sense(e, dt) * h.calm, lead = this.leader(h) || e;
    // Stress: a steady push at a distance is fine, crowding and noise at close range are not.
    const comfort = 0.95; e.stress = clamp(e.stress + (fear > comfort ? (fear - comfort) * 0.085 : -0.035) * dt, 0, 1);
    if (e.state !== 'charge' && !h.passive && e.t > 4 && e.threat && (e.stress > 0.9 || e.rage > 0) && !e.calf) this.charge(e);
    e.rage = Math.max(0, (e.rage || 0) - dt);
    e.think -= dt;
    if (e.think <= 0) {
      e.think = 0.16 + Math.random() * 0.08; const dir = this.heading(e, h); let want = 0, x = 0, z = 0;
      if (e.state === 'charge') { const t = e.target?.where || e.target?.pos || e.target?.root?.position || e.target; if (t) { x = t.x - e.pos.x; z = t.z - e.pos.z; want = 8.2; } }
      else if (e === lead) {
        if (dir.m > 0.16) { x = dir.x; z = dir.z; want = lerp(2.4, 5.4, smooth(0.2, 1.2, dir.m)); if (fear > 1.5) want = 6.6; }
        else if (h.free && h.trail) { x = dir.x; z = dir.z; want = h.pace || 2.6; }
        else if (h.lure && h.quiet > 14) { x = h.lure.x - e.pos.x; z = h.lure.z - e.pos.z; want = Math.hypot(x, z) > h.lure.r * 0.6 ? 1.5 : 0; }
        if (h.goal && dist(e.pos, h.goal) < h.goal.r * 0.4 && fear < 0.4) want = 0;
        if (h.stay && dist(e.pos, h.stay) > h.stay.r) { x = h.stay.x - e.pos.x; z = h.stay.z - e.pos.z; want = Math.max(want, 2.5); }
      } else {
        // Follow a loose slot behind the matriarch; calves tuck in beside her.
        const back = e.calf ? 2.6 : 4 + e.i * 1.5, sx = Math.sin(e.side) * (e.calf ? 2.2 : 3.6 + e.i * 0.5), tx = lead.pos.x - Math.sin(lead.heading) * back + Math.cos(lead.heading) * sx, tz = lead.pos.z - Math.cos(lead.heading) * back - Math.sin(lead.heading) * sx, dx = tx - e.pos.x, dz = tz - e.pos.z, d = Math.hypot(dx, dz) || 1;
        const moving = lead.want > 0.8 || dir.m > 0.2, k = moving ? clamp(d / 6, 0, 1.6) : clamp((d - h.wander - e.i) / 6, 0, 1); x = dx / d * k; z = dz / d * k;
        if (moving) { x += Math.sin(lead.heading) * 0.55; z += Math.cos(lead.heading) * 0.55; want = clamp(lead.speed + (d - 3) * 0.32, 0.8, 7); } else want = k > 0.05 ? 1.7 : 0;
        x += e.push.x * 0.7; z += e.push.z * 0.7; if (fear > 0.55) want = Math.max(want, lerp(2.2, 6.4, smooth(0.5, 1.8, fear)));
      }
      if (want < 0.3 && e.t > e.graze) { e.graze = e.t + 5 + Math.random() * 9; if (Math.random() < 0.6) { e.stroll = 2.5; e.strollH = e.heading + (Math.random() - 0.5) * 2.4; } }
      if (want < 0.3 && e.stroll > 0) { e.stroll -= 0.2; x = Math.sin(e.strollH); z = Math.cos(e.strollH); want = 0.75; }
      if (want > 0 && Math.hypot(x, z) > 0.01) e.wantH = e.state === 'charge' ? Math.atan2(x, z) : this.steer(e, Math.atan2(x, z)); e.want = want;
      // Getting nowhere against trees: slip through for a moment.
      if (want > 1.5 && e.moved < 0.35 * want * 0.2) { e.stuck += 0.2; if (e.stuck > 1.4) { e.ghost = 1.6; e.stuck = 0; } } else e.stuck = Math.max(0, e.stuck - 0.1); e.moved = 0;
    }
    if (e.state === 'charge') this.chargeUpdate(e, dt);
    // Motion.
    const off = Math.abs(wrap(e.wantH - e.heading)), dep = G.ground.depthAt(e.pos.x, e.pos.z, 0), wade = 1 - clamp(dep * 0.22, 0, 0.55); const before = e.heading;
    e.heading = turnTo(e.heading, e.wantH, (e.state === 'charge' ? 1.5 : e.calf ? 2.3 : 1.35) * dt * (e.want > 0.2 ? 1 : 0)); e.speed = damp(e.speed, e.want * wade * clamp(1.2 - off * 0.55, 0.15, 1), e.want > e.speed ? 1.3 : 2.2, dt);
    const ox = e.pos.x, oz = e.pos.z; e.pos.x += Math.sin(e.heading) * e.speed * dt; e.pos.z += Math.cos(e.heading) * e.speed * dt; e.ghost -= dt;
    const hit = e.ghost > 0 ? null : G.ctx.colliders.resolve(e.pos, e.r * TREE_GIVE, e.pos.y + 0.6, 1.5, c => c.tag === 'fence'); if (hit && hit.c.tag !== 'tree') e.speed *= 0.97;
    e.pos.x = clamp(e.pos.x, -970, 970); e.pos.z = clamp(e.pos.z, -970, 970); e.moved = (e.moved || 0) + Math.hypot(e.pos.x - ox, e.pos.z - oz);
    const gy = Math.max(G.ground.heightAt(e.pos.x, e.pos.z, 0), -e.h * 0.62); e.pos.y = damp(e.pos.y, gy, 12, dt); if (Math.abs(e.pos.y - gy) > 1) e.pos.y = gy;
    // Body follows the slope along its length.
    const L = e.h * 0.5, fy = G.ground.heightAt(e.pos.x + Math.sin(e.heading) * L, e.pos.z + Math.cos(e.heading) * L, 0), by = G.ground.heightAt(e.pos.x - Math.sin(e.heading) * L, e.pos.z - Math.cos(e.heading) * L, 0), pit = dep > 1 ? 0 : clamp(-Math.atan2(fy - by, 2 * L), -0.4, 0.4); e.tilt = damp(e.tilt || 0, pit * 0.75, 4, dt);
    e.actor.root.rotation.set(e.tilt, e.heading, 0, 'YXZ');
    e.call -= dt * (1 + fear * 2); let trumpet = false; if (e.call < 0) { e.call = 9 + Math.random() * 16; if (fear > 0.9 || e.stress > 0.6) { trumpet = !e.calf; G.audio.trumpet(e.pos, e.calf ? 1.7 : 1); } else G.audio.rumble(e.pos, e.calf ? 1.6 : 1); }
    e.step += e.speed * dt; if (e.step > e.h * 0.75) { e.step = 0; G.world.settlements?.trample?.(e.pos.x, e.pos.z, e.r * 0.9, Math.sin(e.heading), Math.cos(e.heading)); G.audio.stomp(e.pos, e.h / 3 * clamp(e.speed / 5, 0.25, 1)); if (dep > 0.1) G.fx.splash(e.pos.x, 0, e.pos.z, 0.7); else if (e.speed > 3.5) G.fx.dust(e.pos.x, e.pos.y + 0.2, e.pos.z, 1.1, 1); }
    e.actor.set({ speed: e.speed, turn: wrap(e.heading - before) / Math.max(dt, 1e-3), alarm: clamp(Math.max(e.stress, fear * 0.45, e.state === 'charge' ? 1 : 0), 0, 1), ...(trumpet || e.trumpetNow ? { trumpet: true } : {}) }); e.trumpetNow = false; e.actor.update(G.visual ? dt : 0);
  }
  charge(e, target = e.threat) { if (!target || e.dead || e.calf || e.herd.passive) return; e.state = 'charge'; e.target = target; e.chargeT = 0; e.t = 0; e.mock = !(e.rage > 0) && Math.random() < 0.45; e.think = 0; this.G.audio.trumpet(e.pos, 0.95, 1.3); e.trumpetNow = true; this.G.emit('charge', { e }); }
  chargeUpdate(e, dt) {
    e.chargeT += dt; const p = this.G.player, t = e.target, tp = t?.where || t?.pos || t?.root?.position; const end = () => { e.state = 'calm'; e.stress = 0.42; e.t = 0; e.rage = 0; e.want = 0; };
    if (!tp || e.chargeT > 8 || t.dead || t.down || (e.mock && dist(tp, e.pos) < 7)) return end();
    const reach = e.r + (p.vehicle ? 1.6 : 0.9); if (dist(tp, e.pos) < reach && e.hitCool <= 0) {
      e.hitCool = 1.2; const s = Math.sin(e.heading), c = Math.cos(e.heading);
      if (t === p) { if (p.vehicle) { const b = p.vehicle.body, m = b.tune.mass; b.impulse(s * m * 4.5, m * 1.6, c * m * 4.5, b.pos.x, b.pos.y + 0.5, b.pos.z); b.impact = Math.max(b.impact, 6); p.hurt(16, e.pos, 'elephant'); if (p.vehicle?.kind === 'bike') this.G.vehicles.throwRider(e.pos); } else { p.vel.set(s * 8, 0, c * 8); p.vy = 3.4; p.grounded = false; p.hurt(38, e.pos, 'elephant'); this.G.cam.addShake(1); } }
      else if (t.pos && t.hostile) this.G.people.knock(t, s, c, 100); end();
    }
  }
  hurt(e, n, by) {
    if (e.dead) return; e.health -= n; e.stress = Math.min(1, e.stress + 0.25); e.threat = by || e.threat; this.G.emit('elephantHurt', { e, n, by });
    if (e.calf) { const near = e.herd.list.filter(o => !o.calf && !o.dead && dist(o.pos, e.pos) < 45).sort((a, b) => dist(a.pos, e.pos) - dist(b.pos, e.pos)).slice(0, 2); for (const o of near) { o.rage = 6; this.charge(o, by); } } else if (Math.random() < 0.5) { e.rage = 5; this.charge(e, by); }
    this.G.audio.trumpet(e.pos, e.calf ? 1.7 : 1, 1.2); e.trumpetNow = true;
    if (e.health <= 0) { e.dead = true; e.speed = 0; e.state = 'dead'; e.actor.set({ dead: true, speed: 0, alarm: 0 }); this.G.emit('elephantDied', { e, by }); }
  }
  blockVehicle(v) {
    const b = v.body; for (const e of this.all) {
      if (e.dead || Math.abs(e.pos.x - b.pos.x) > 6 || Math.abs(e.pos.z - b.pos.z) > 6) continue; for (const c of b.circles()) {
        const dx = c.x - e.pos.x, dz = c.z - e.pos.z, d = Math.hypot(dx, dz) || 0.01, pen = c.r + e.r - d; if (pen <= 0) continue; const s = b.push(dx / d, dz / d, Math.min(pen, 0.3), c.x, c.z, 0.05, 0.1); e.speed *= 0.9;
        if (s > 2.4 && e.hitCool <= 0) { e.hitCool = 1; b.impact = Math.max(b.impact, s); const by = this.G.player.vehicle === v ? this.G.player : v; this.hurt(e, s * (v.kind === 'jeep' ? 3.4 : 1.2), by); e.rage = 6; this.charge(e, by); if (by === this.G.player) this.G.emit('rammedElephant', { e, s }); }
      }
    }
  }
  blockWalker(p) { for (const e of this.all) { if (e.dead) continue; const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dz) || 0.01, pen = p.radius + e.r * 0.85 - d; if (pen > 0) { p.pos.x += dx / d * pen; p.pos.z += dz / d * pen; } } }
}
