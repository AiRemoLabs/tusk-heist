// Builds the shared context and every module in order, reporting real progress, then runs the frame loop.
import * as THREE from 'three';
import * as layout from '../core/layout.js';
import { Colliders } from '../core/colliders.js';
import { createGame } from './game.js';
import { prewarm } from './prewarm.js';
import { loadSave } from './save.js';
import { uiRoot, el } from './hud.js';
import { loadScreen, lightLamps } from './kerala.js';

const paint = () => new Promise(r => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 60); });
export async function boot(mods, canvas) {
  const root = uiRoot(), load = el('load', loadScreen()); root.append(load); const st = load.querySelector('.st');
  const steps = [], add = (w, label, fn) => steps.push({ w, label, fn }), q = new URLSearchParams(location.search).get('quality') || loadSave().settings.quality, world = {}; let ctx, game;
  add(2, 'Opening the range', () => {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }), pr = Math.min(devicePixelRatio || 1, q === 'high' ? 1.25 : 1); renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false;
    const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.25, 5000); camera.layers.enable(1); camera.layers.enable(2); camera.position.set(-300, 60, 500);
    ctx = { renderer, scene: new THREE.Scene(), camera, layout, terrain: null, colliders: new Colliders(), sun: { dir: new THREE.Vector3(0.6, 0.18, 0.5).normalize(), color: new THREE.Color(1, 0.8, 0.6), light: null, night: 0 }, wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(0.8, 0.6) }, strength: { value: 0.6 } }, disturbers: [], quality: { level: q, pixelRatio: pr }, events: new EventTarget(), env: null };
  });
  add(22, 'Raising the Ghats', async () => { world.terrain = ctx.terrain = await mods.createTerrain(ctx); ctx.scene.add(ctx.terrain.object); });
  // The pipeline patches three's light shaders, so it must exist before any other material compiles.
  add(14, 'Letting in the light', async () => { world.pipeline = await mods.createPipeline(ctx); world.pipeline.setTime('golden'); });
  add(8, 'Filling the river', async () => { world.water = await mods.createWater(ctx); });
  add(18, 'Building the village and town', async () => { world.settlements = await mods.createSettlements(ctx); });
  add(20, 'Growing the forest', async () => { world.vegetation = await mods.createVegetation(ctx); });
  add(8, 'Fetching the jeep', async () => { await mods.loadModels?.(); mods.setGround?.((x, z) => ctx.terrain.heightAt(x, z)); });
  add(10, 'Waking the herds', () => { game = createGame(ctx, world, { elephant: mods.createElephant, human: mods.createHuman, jeep: mods.createJeep, bike: mods.createBike }); });
  add(8, 'Gathering the cast', () => prewarm(ctx, mods, () => render(1 / 60), paint).then(() => game.wardrobe.warm()));
  add(6, 'First light', () => render(1 / 60));
  let last = 0, fps = 60;
  function render(dt) { const { renderer } = ctx; renderer.info.reset(); ctx.wind.time.value += dt; world.terrain.update?.(dt); world.vegetation.update?.(dt); world.settlements.update?.(dt); world.water.update?.(dt); world.water.prerender?.(dt); game?.mirrors?.render(renderer, ctx.scene, ctx.camera); world.pipeline.render(dt); }
  function frame(now) {
    requestAnimationFrame(frame); const real = Math.max(0, (now - last) / 1000); last = now; if (real > 0) fps += (1 / Math.max(real, 0.002) - fps) * 0.05; const dt = Math.min(real, 0.05), manual = window.__manual; if (!manual) game.update(dt); if (!window.__norender && dt > 0) render(manual ? 1 / 60 : dt);
    const s = world.pipeline.stats, i = ctx.renderer.info; window.__info = { fps: Math.round(fps), calls: s?.calls ?? i.render.calls, triangles: s?.triangles ?? i.render.triangles, frameCalls: i.render.calls, programs: i.programs?.length };
  }
  addEventListener('resize', () => { ctx.camera.aspect = innerWidth / innerHeight; ctx.camera.updateProjectionMatrix(); world.pipeline.resize(innerWidth, innerHeight); });
  const total = steps.reduce((a, s) => a + s.w, 0), times = window.__boot = {}; let done = 0;
  lightLamps(load, 0); await Promise.race([document.fonts?.load?.('700 40px Manjari', 'Tആ'), new Promise(r => setTimeout(r, 700))]).catch(() => {});
  try { for (const s of steps) { st.textContent = s.label; await paint(); const t = performance.now(); await s.fn(); times[s.label] = Math.round(performance.now() - t); done += s.w; lightLamps(load, done / total); } await paint(); } catch (e) { st.textContent = 'The game could not start: ' + e.message; throw e; }
  // The loading page leaves only when the scene behind it is drawn and moving; the menu comes in at that moment, not before.
  last = performance.now(); requestAnimationFrame(frame); for (let i = 0; i < 3; i++) await paint();
  load.remove(); game.menu.title(); window.__ready = true; return { ctx, world, game };
}
