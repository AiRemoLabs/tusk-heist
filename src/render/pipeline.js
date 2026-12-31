// Frame pipeline: sky, sun, shadows, HDR scene, AO, air, clouds, TAA, motion blur, bloom, grade.
import * as THREE from 'three';
import { GpuTimers } from './pass.js';
import { createView } from './view.js';
import { createAtmosphere, sunTransmittance } from './atmosphere.js';
import { createNoise } from './noise.js';
import { patchShaders, createSunShadows, setFieldTexture, G } from './shadows.js';
import { createAir } from './air.js';
import { createClouds } from './clouds.js';
import { createPost } from './post.js';
import { PRESETS, QUALITY } from './presets.js';

const MOON_TINT = [0.62, 0.78, 1.0], D2R = Math.PI / 180;
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const dirOf = (el, az, v) => { el *= D2R; az *= D2R; return v.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)); };

export function createPipeline(ctx) {
  const { renderer, scene, camera } = ctx;
  patchShaders();
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  scene.background = null; scene.fog = null; camera.layers.enable(1); camera.layers.enable(2);
  const gl = renderer.getContext(), timers = new GpuTimers(gl);
  const V = createView(), noise = createNoise(renderer), atmo = createAtmosphere(ctx), air = createAir(ctx, V, atmo, noise), clouds = createClouds(ctx, V, atmo, air.C), post = createPost(ctx, V), shadows = createSunShadows(ctx);
  scene.add(atmo.sky);
  setFieldTexture(air.field.texture); G.tsA.value.set(1, 0, 1, 0.7);

  const sun = ctx.sun ??= {}; sun.dir ??= new THREE.Vector3(); sun.color ??= new THREE.Color(); sun.light = shadows.near; sun.night = 0;

  const airRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  let main = null, W = 0, H = 0, Q = QUALITY.high, frame = 0, cut = true;
  let cur = structuredClone(PRESETS.golden), from = null, to = null, tt = 0, dur = 0, name = 'golden', dirty = 2, envAge = 0;
  const stats = { calls: 0, triangles: 0 };

  const T = [0, 0, 0], Tm = [0, 0, 0], vS = atmo.S.uSunDir.value, vM = atmo.S.uMoonDir.value;
  function applyTime() {
    const p = cur, S = atmo.S, SU = atmo.SU, E = atmo.env;
    dirOf(p.sunEl, p.sunAz, vS); dirOf(p.moonEl, p.moonAz, vM); S.uTurb.value = p.turb;
    S.uSunE.value.setScalar(p.sunE); S.uMoonE.value.fromArray(MOON_TINT).multiplyScalar(p.moonE); S.uGlow.value.fromArray(p.glow);
    sunTransmittance(p.sunEl * D2R, p.turb, T); sunTransmittance(p.moonEl * D2R, p.turb, Tm);
    const s = T.map(x => x * p.sunE), m = Tm.map((x, i) => x * p.moonE * MOON_TINT[i]);
    const ls = s[0] * .3 + s[1] * .6 + s[2] * .1, lm = m[0] * .3 + m[1] * .6 + m[2] * .1, k = Math.min(1, Math.abs(ls - lm) / (ls + lm + 1e-6) * 2.5), c = ls >= lm ? s : m;   // sun and moon hand over at zero, so the light never jumps
    sun.dir.copy(ls >= lm ? vS : vM); if (sun.dir.y < 0.03) { sun.dir.y = 0.03; sun.dir.normalize(); }
    const I = Math.max(c[0], c[1], c[2], 1e-6); sun.color.setRGB(c[0] / I, c[1] / I, c[2] / I); shadows.near.color.copy(sun.color); shadows.near.intensity = I * k; sun.night = p.night;
    E.uKeyDir.value.copy(sun.dir); E.uKeyE.value.set(c[0], c[1], c[2]).multiplyScalar(k); E.uCover.value = p.coverage;
    // Clouds stand above the haze and get a little more, less reddened light.
    const hi = clouds.U.uKeyE.value; sunTransmittance((p.sunEl + 1.6) * D2R, p.turb * .7, T); if (ls >= lm) hi.set(T[0], T[1], T[2]).multiplyScalar(p.sunE * k); else hi.copy(E.uKeyE.value);
    SU.uDisc.value.set(s[0], s[1], s[2]).multiplyScalar(14); SU.uMoonDisc.value.fromArray(m).multiplyScalar(4.2 * THREE.MathUtils.smoothstep(p.moonEl, -2, 6)); SU.uStars.value = p.stars * .55; SU.uCoverage.value = p.coverage;
    const amb = .02 * p.sunE + .012 * p.moonE; SU.uCloudAmb.value.set(amb, amb * 1.02, amb * 1.12).add(S.uGlow.value).multiplyScalar(THREE.MathUtils.clamp((p.sunEl + 6) / 16, .12, 1));
    const A = air.U; A.uHaze.value = p.haze; A.uHazeH.value = p.hazeH; A.uValley.value = p.valley; A.uMistK.value = p.mist; A.uAmb.value = p.amb; A.uHg.value = p.hg; clouds.U.uDens.value = p.dens;
    const f = post.fin.u; f.uBloomK.value = p.bloom; f.uSat.value = p.sat; f.uContrast.value = p.contrast; f.uVig.value = p.vig; f.uShadow.value.fromArray(p.shadow); f.uHigh.value.fromArray(p.high);
    scene.environmentIntensity = p.env;
  }
  const lerpP = (a, b, t) => { const r = {}; for (const k in b) { if (Array.isArray(b[k])) r[k] = b[k].map((x, i) => a[k][i] + (x - a[k][i]) * t); else if (k.endsWith('Az')) { const d = ((b[k] - a[k] + 540) % 360 + 360) % 360 - 180; r[k] = a[k] + d * t; } else r[k] = a[k] + (b[k] - a[k]) * t; } return r; };

  function setTime(preset, seconds = 0) {
    const p = PRESETS[preset]; if (!p) throw new Error('unknown time preset ' + preset); name = preset;
    if (seconds > 0) { from = cur; to = p; tt = 0; dur = seconds; } else { cur = structuredClone(p); to = null; dirty = 2; clouds.reset(); post.reset(true); applyTime(); }
  }

  function alloc() {
    if (!W) return;
    main?.dispose(); main?.depthTexture?.dispose();
    main = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
    main.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); main.depthTexture.minFilter = main.depthTexture.magFilter = THREE.NearestFilter;
    V.uDepth.value = main.depthTexture; V.uRes.value.set(W, H);
    airRT.setSize(Math.ceil(W / Q.airScale), Math.ceil(H / Q.airScale)); clouds.setSize(Math.ceil(W / Q.cloudScale), Math.ceil(H / Q.cloudScale)); post.setSize(W, H); cut = true;
  }
  const size = new THREE.Vector2();
  // w, h in CSS pixels; the renderer pixel ratio is applied here.
  function resize(w, h) {
    renderer.setPixelRatio(ctx.quality?.pixelRatio ?? Math.min(devicePixelRatio, 1.5)); renderer.setSize(w, h); renderer.getDrawingBufferSize(size);
    camera.aspect = w / h; camera.updateProjectionMatrix(); if (size.x !== W || size.y !== H) { W = size.x; H = size.y; alloc(); }
  }
  function setQuality(level) {
    Q = QUALITY[level] ?? QUALITY.high; if (ctx.quality) ctx.quality.level = level;
    shadows.setSizes(Q.near, Q.far, Q.useFar); air.U.uFarOn.value = Q.useFar ? 1 : 0;
    air.air.define('STEPS', Q.airSteps); air.air.define('SCALE', Q.airScale); post.comp.define('ASCALE', Q.airScale); clouds.march.define('STEPS', Q.cloudSteps); clouds.march.define('SCALE', Q.cloudScale);
    alloc();
    if (W && ctx.quality?.pixelRatio && ctx.quality.pixelRatio !== renderer.getPixelRatio()) { renderer.getSize(size); resize(size.x, size.y); }
  }

  const curVP = new THREE.Matrix4(), prevVP = new THREE.Matrix4(), tr = new THREE.Matrix4(), pos = new THREE.Vector3(), lastPos = new THREE.Vector3(), q = new THREE.Quaternion(), lastQ = new THREE.Quaternion(), e = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const seenDis = new WeakMap();
  let windX = 0, windZ = 0, time = 0;
  function render(dt = 1 / 60) {
    if (!W) { renderer.getSize(size); resize(size.x, size.y); }
    frame++; time += dt; timers.frameBegin();
    if (to) tt += dt; if (to && (dur < 10 || frame % 3 === 0 || tt >= dur)) { const t = Math.min(1, tt / dur), s = t * t * (3 - 2 * t); cur = lerpP(from, to, s); applyTime(); dirty = Math.max(dirty, 1); if (t >= 1) { to = null; dirty = 2; } }

    // wind drift
    const wd = ctx.wind?.dir?.value, ws = ctx.wind?.strength?.value ?? .5; const wx = wd ? wd.x : 1, wz = wd ? wd.y : .3; windX += wx * dt * (2 + 4 * ws); windZ += wz * dt * (2 + 4 * ws);
    air.U.uWind.value.set(-windX * .55, -time * .12, -windZ * .55); atmo.SU.uCloudOff.value.set(-windX * 1.4, -windZ * 1.4); atmo.SU.uTime.value = time;

    // camera
    if (camera.parent === null) camera.updateMatrixWorld(); else camera.updateWorldMatrix(true, false);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    pos.setFromMatrixPosition(camera.matrixWorld); q.setFromRotationMatrix(camera.matrixWorld);
    if (pos.distanceTo(lastPos) > 9 || q.angleTo(lastQ) > .55) cut = true;
    const P = camera.projectionMatrix.elements, tx = 1 / P[0], ty = 1 / P[5]; camera.matrixWorld.extractBasis(e[0], e[1], e[2]);
    V.uCam.value.copy(pos); V.uR.value.copy(e[0]).multiplyScalar(tx); V.uU.value.copy(e[1]).multiplyScalar(ty); V.uF.value.copy(e[2]).negate(); V.uNF.value.set(camera.near, camera.far); V.uFrame.value = frame;
    curVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); if (cut) prevVP.copy(curVP);
    tr.makeTranslation(pos.x, pos.y, pos.z); V.uCur.value.multiplyMatrices(curVP, tr); V.uPrev.value.multiplyMatrices(prevVP, tr);
    const ds = ctx.disturbers ?? []; let n = 0;
    if (ds.length) { const near = ds.length > 8 ? [...ds].sort((a, b) => (a.x - pos.x) ** 2 + (a.z - pos.z) ** 2 - (b.x - pos.x) ** 2 - (b.z - pos.z) ** 2) : ds; for (; n < Math.min(8, near.length); n++) { const d = near[n], sp = Math.hypot(d.vx || 0, d.vz || 0); V.uDis.value[n].set(d.x, d.y ?? 0, d.z, d.r ?? 1); let dy = 0; const o = seenDis.get(d); if (o) { dy = (d.y ?? 0) - o.y; if (Math.abs(dy) > 1) dy = 0; o.y = d.y ?? 0; } else seenDis.set(d, { y: d.y ?? 0 }); V.uDisV.value[n].set((d.vx || 0) * dt, dy, (d.vz || 0) * dt, sp); } }
    V.uDisN.value = n;

    // time-of-day tables
    if (dirty) { atmo.updateLuts(); air.updateSunField(); if (dirty === 2 || ++envAge >= 12) { atmo.updateEnv(scene); envAge = 0; } dirty = 0; }
    timers.run('field', () => air.updateField(), renderer);

    // scene
    shadows.update(sun.dir, camera);
    const jx = (halton(frame % 16 + 1, 2) - .5) * 2 / W, jy = (halton(frame % 16 + 1, 3) - .5) * 2 / H; V.uJit.value.set(jx, jy); G.tsA.value.y = 5.588238 * (frame % 64);
    const p8 = P[8], p9 = P[9]; P[8] -= jx; P[9] -= jy; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    atmo.SU.uMain.value = 1;
    timers.run('scene', () => { renderer.shadowMap.needsUpdate = true; shadows.near.shadow.needsUpdate = true; renderer.setRenderTarget(main); renderer.render(scene, camera); }, renderer);
    stats.calls = renderer.info.render.calls; stats.triangles = renderer.info.render.triangles;
    atmo.SU.uMain.value = 0; P[8] = p8; P[9] = p9; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    const ac = renderer.autoClear;
    if (Q.ao) timers.run('ao', () => post.renderAO(), renderer);
    const A = air.U; A.uSh0.value = shadows.near.shadow.map?.depthTexture ?? null; A.uSh1.value = Q.useFar ? shadows.far.shadow.map?.depthTexture ?? null : A.uSh0.value; A.uM0.value.copy(shadows.near.shadow.matrix); A.uM1.value.copy(shadows.far.shadow.matrix);
    air.updateLights(pos, sun.night); timers.run('air', () => air.air.render(renderer, airRT), renderer);
    if (cut) clouds.reset();
    timers.run('clouds', () => clouds.render(renderer), renderer);
    timers.run('composite', () => post.composite(main.texture, airRT.texture, clouds.texture, Q.ao), renderer);
    if (cut) post.reset();
    timers.run('taa', () => post.renderTAA(), renderer);
    timers.run('post', () => post.finish(cur.exposure, dt, Q.mb && !cut), renderer);
    renderer.autoClear = ac; renderer.setRenderTarget(null);
    timers.frameEnd(); prevVP.copy(curVP); lastPos.copy(pos); lastQ.copy(q); cut = false;
  }

  applyTime(); setQuality(ctx.quality?.level ?? 'high');
  return {
    setTime, presets: Object.keys(PRESETS), render, resize, setQuality, skipMotionBlur() { cut = true; }, stats,
    // The view from under water. The colour of the water follows the daylight.
    under(on) { const l = shadows.near, d = Math.max(sun.dir.y, .12), k = l.intensity * (.018 + .02 * d) + .004; post.under(on ? time % 1000 + 1 : 0, .20 * k, .62 * k, .46 * k); },
    timings() { return timers.read(); },   // measured on a later frame; call again after a few frames
    get time() { return name; }, get exposure() { return cur.exposure; }, params: () => cur, refreshShadows() { shadows.refresh(); }, _: { atmo, air, clouds, post, shadows, applyTime },
  };
}
