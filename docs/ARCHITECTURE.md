# Architecture and module contract
three.js WebGLRenderer (WebGL2, GLSL, not WebGPU/TSL), Vite, plain JS modules. Everything is made in code **except the jeep, dirt bike and people**, which are downloaded models in `public/models/` (licences in `CREDITS.md`).
Read `docs/ABSTRACT.md` (game), `docs/VISUAL_PROMPTS.md` (visual bar), `src/core/layout.js` (map; +x east, +z south, metres), `src/core/colliders.js`.

## ctx (built by src/main.js, passed to every factory)
`{ renderer, scene, camera, layout, terrain, colliders, sun, wind, disturbers, quality, events, env }`
- `terrain`: see below. `sun`: `{ dir: Vector3 (towards sun, unit), color: Color (linear), light: DirectionalLight, night: 0..1 }`, owned by the pipeline.
- `wind`: `{ time: {value}, dir: {value: Vector2}, strength: {value} }`; share these uniform objects, main.js advances `time`.
- `disturbers`: array of `{ x, y, z, r, vx, vz, kind }` refreshed every frame by the game (player, vehicles, elephants). Grass bends away, water makes wakes, mist opens. Use at most the 8 nearest.
- `quality`: `{ level: 'high'|'medium'|'low', pixelRatio }`. `events`: EventTarget.
- Forward for every actor and vehicle is **+z at rotation.y = 0**; heading `h` moves along (sin h, cos h). Origin at ground contact. Real-world scale.

## Rendering rules
- Pipeline renders the scene to a linear HDR half-float target with a depth texture, then does air, clouds, post and tone mapping. `renderer.toneMapping = NoToneMapping`. No scene.fog, no per-material fog, no tone mapping in materials.
- Camera near 0.25, far 5000, standard (non-log, non-reversed) depth.
- Layers: 0 everything; 1 grass, small props and particles (main camera sees them, water mirror and shadows skip them). 2 water surface.
- Emissive above 1.0 blooms.
- Transparent surfaces must keep depthWrite false except the water, which writes depth.
- Instance or merge. Whole-scene budget in the main view: < 700 draw calls, < 3.5 M triangles. Sun shadows: a sharp map about 175 m wide round the player and a wide one (1500 m) for distant trees, refreshed as the player moves. Roads marked `trail` in `layout.js` are forest tracks: the player's route uses them, mission traffic does not. Re-run the terrain bake after changing any road.
- Target: 60 fps at 1440x900 on an Apple M5 Pro. GPU budget: scene+shadows 7 ms, water 1.5, air 2, clouds 2, post 1.5.

## Modules (owner in brackets). Edit only your own files.
**[terrain]** `tools/bake-terrain.mjs` writes `public/terrain/*`; `src/world/terrain.js`
`await createTerrain(ctx) -> { object, heightAt(x,z), normalAt(x,z,out?), surfaceAt(x,z) -> 'tar'|'dirt'|'grass'|'rock'|'mud'|'water', heightTex (R32F or R16F, metres, HEIGHT_RES², LinearFilter if supported), maskTex (RGBA8: r road-dirt, g road-tar, b wetness/riverbank, a sediment/flow), uvFor: uv = (xz + 1024) / 2048, update(dt) }`
**[pipeline]** `src/render/pipeline.js` + `src/render/*`
`createPipeline(ctx) -> { setTime(preset, seconds=0), presets, render(dt), resize(w,h), setQuality(level), timings(), skipMotionBlur() }` presets: `golden` (sun 10°), `dawn` (mist), `day`, `dusk`, `night` (moon, readable). Owns sun light, shadows, sky, env map (scene.environment), air, clouds, mist, post. render() draws the frame. `timings()` returns GPU ms for each pass.
**[nature]** `src/world/water.js` `createWater(ctx) -> { update(dt) , prerender(dt) }` (prerender does the mirror pass, called before pipeline.render); `src/world/vegetation.js` `createVegetation(ctx) -> { object, update(dt) }` adds tree colliders with tag 'tree'.
**[settlements]** `src/world/settlements.js` `createSettlements(ctx) -> { object, update(dt), setNight(0..1), spawns }` village, farms, town, camps A and B, sanctuary gate, bridge, road furniture; `spawns` = named arrays of `{x,z,rot}` : villagers, townsfolk, campA, campB, grove, crates, informant, jeep, bike, cropRows, buyer. Adds box colliders with tag 'building'.
**[actors]** `src/actors/elephant.js`, `people-model.js` (officer, poachers, leader, buyer), `commoners.js` (villagers and townspeople: body, clothes and skin colours), `vehicles-model.js`, `models.js` (loads the GLB files, must finish before any actor is created). `vehicles.js` holds the earlier drawn vehicles and is no longer used by the game. The skeleton and poses are in code, not in the GLB files
`createElephant({ kind:'cow'|'bull'|'calf'|'tusker', seed }) -> { root, height, radius, set({ speed, turn, alarm:0..1, dead, trumpet, tusks:boolean }), update(dt), dispose() }`
`createHuman({ role:'officer'|'poacher'|'boss'|'villager'|'towns'|'buyer', seed }) -> { root, set({ speed, aim:boolean, aimPitch, crouch, dead, seated:null|'jeep'|'bike'|'chair'|'cycle', cheer, fire, weapon:null|'rifle'|'pistol'|'torch' }), muzzle:Object3D, update(dt), dispose() }`
`createJeep({variant:'forest'|'poacher'}) / createBike() -> { root, spec:{ wheelbase, track, wheelRadius, halfLength, halfWidth, height, wheels:[{x,z}] }, set({ speed, steer, suspension:[..per wheel, m], lean, brake, lights }), seat:Object3D, exit:Object3D, update(dt), dispose() }`
**[game]** `src/game/*` `createGame(ctx, world) -> { update(dt), state }` where world = `{ terrain, water, vegetation, settlements, pipeline }`. Input, camera, on-foot and vehicle physics, herd AI, poacher AI, combat, missions, HUD (DOM), audio (WebAudio synth), menu, save.

## Testing
Dev server: http://localhost:5199 (already running, do not start or stop it; HMR is off). Make your own page `dev/<module>.html` which sets `window.__ready = true` once drawn. Then `node tools/shot.mjs <url> <out.png> [--js ..] [--wait ms]`. It uses the real GPU. **Look at the PNG with Read** and iterate. Until a module you depend on exists, use a small local stand-in in your dev page.

## Pipeline integration notes (as built)
- Order: terrain, then pipeline, then everything else. The pipeline patches three's light shader chunks, so it must exist before any material first compiles.
- WebGLRenderer with `antialias: false` (TAA does edges). `resize(w,h)` takes CSS pixels. `shadowMap.autoUpdate` is false; mirror passes reuse the last maps.
- `sun.color` is normalised: multiply by `sun.light.intensity`. At night `sun.dir` is the moon. Custom light loops use directional light 0 only (light 1, `sun-far`, only carries a shadow map).
- The pipeline takes 3 texture units in every lit material. The limit is 16 in total including env map: lit materials should use at most about 10 of their own (use texture arrays/atlases).
- `disturbers`: `y` at ground level, `vx`/`vz` in m/s, and keep the same object per actor each frame; TAA and motion blur use them for motion vectors.
- Call `pipeline.skipMotionBlur()` on camera cuts. `timings()` hitches a frame: never poll it in play.
- Sky is a mesh on layer 0. Keep vehicle headlights well under 400 cd.

## People and water
- Town streets: `TOWN_GRID` and `STREETS` in `layout.js` define the loop with rounded corners, the side street and the junction kerb radius. `town.js` builds the asphalt, kerbs and pavements from them; the map and the player's route use the same lines. No terrain bake is needed.
- Horn: `Vehicles.update` calls `People.honk(v)`; people ahead get `n.aside` (a spot at the edge of the road) and stay there while `waiting(n)` is true. Fright is separate and only comes from being touched.
- The village is drawn in blocks of 56 m (`areas.js`): full detail within 105 m, own shadows within 26 m, simple stand-ins beyond.
- Village life: the lanes are the `lane` roads in `layout.js` (re-run `tools/bake-terrain.mjs` after changing one). `plan.js` places the houses along them and joins them into closed `villageRounds`. `People.village()` puts walkers, joggers and cyclists on those rounds and seats a few people on verandas (`sitter` houses). `src/actors/bicycle.js` builds the bicycle from the `CYCLE` measurements in `people-model.js`.
- Village plan: `villageAt(u, v)` in `layout.js` gives a point u metres along the main road and v metres to its left. The user chose this plan from five drawings: four straight streets (south, cross, hill, east) and winding lanes for the rest. The winding street through the middle belongs to `north`, because missions drive it. `southRoad` is the long tar road from the village to the east side of the town. It is `trail: true`, so mission traffic does not use it.
- Riders: `People.mount()` puts somebody on a bicycle (`bicycle.js`) or a scooter (`scooter.js`). `People.tour()` sends riders round `longRound` (main road out, south road home) in free roam only. Riders match the speed of whoever is ahead, overtake, and go round solid things.
- Jeep mirrors: `mirrors.js` draws the view behind for at most one mirror every second frame, and only from the driver's eyes.
- Full screen: the button in Settings (`menu.js` `full()`). Where the browser allows it, Esc stays a game key and a long press leaves full screen.
- Hands on controls: `clasp()` in `people-model.js` puts a hand round a bar given a point on it and its direction. The officer has a closed-hand shape (morph target 0) used while driving.
- Dirt bike steering: `turnG` limits the bars to the side force the tyres can use at the current speed, `steerRate` / `steerBack` set how fast they turn in and return, `yawHold` keeps the bike on the line the bars ask for.
- Villagers and townspeople: `tools/people/bake.mjs` turns the source models into `public/models/{saree,elder,salwar,young,mundu_man,kurta}.glb`. It adds joint positions, bone weights and a light version. `human.js` now only supplies the choice of man or woman per seed (`outfit`).
- `set({ reload: 0..1, wet: 0..1, wetY: metres })` on a person drives the reload hands and wet clothes (officer only).
- `world.water.splash(x, z, strength, vx, vz)`, `ripple(x, z, radius, push)` and `drip(...)` are the water effects. `ctx.disturbers` still makes wakes.
- Hairpin road: `HAIRPINS` and the `hairpin` road (`stacked: true`) in `layout.js`; barriers, numbered boards and the viewpoint are `hairpins()` in `buildings/infra.js`.
- Waterfall: `FALLS` in `layout.js` (stream, lip, pool, channel to the river). All open water is at `WATER_LEVEL`; `world/falls.js` draws the stream, the sheet, foam and mist. Re-run `tools/bake-terrain.mjs` after changing either.
- Swimming: `game/swim.js` takes over from the walking code in `Officer.update` where the water is deeper than 0.95 m and gives back at 0.78 m (the ford, 0.7 m, is still walked). The body always lies flat in the water, also at rest. The pose is `swim()` in `people-model.js`; the view from under water is `under()` in the pipeline.
- Views (`game/views.js`), time of day (`game/daytime.js`, free roam only; missions set their own) and clothes (`game/wardrobe.js`, models in `actors/costumes.js`) are saved in the settings.
- Market people: `world/buildings/folk.js` says where everybody stands, sits and works; open shop bays are only known while `town.js` builds them, so it collects them in `X.folk` (`spawns.market`). `People.market()` creates the people. Those inside have a fixed floor height and skip collisions (a shop is one solid box); they are drawn within 52 m, those on the pavement within 120 m. Poses: `set({ act: 'talk'|'serve'|'pick' })`.
- Sitting: `folk.js` `seat()` entries end up in `spawns.seats`; `Officer.sit()/rise()`. A seat must not be used by one of the people as well.
- Eye-level views (`views.js` `lens()`): the camera starts at 7 cm instead of 25 cm, and `actors/eyes.js` leaves out only the officer's head, neck and collar; the rest of the body is seen when looking down or aside. `NECK` in `views.js` limits the look to 77° each side; on foot the body then follows at up to 5.5 rad/s (`Officer.follow`). On the bike `upright` makes the rider sit straighter so the handlebar is in front of the eyes.
- Resting height of the driver's eyes: settings `eyeJeep` / `eyeBike` (degrees above level), read by `Views.rest()`. The page is `Menu.eyes()`; `eye-preview.js` seats the officer in its own parked vehicle and puts everything back on closing. While `G.eyes.on`, `G.update` runs only the preview. Every new officer material must call `eyesOnly()`.
- People are frightened only by being touched (`struck`, `bumps`, `frighten` in `people.js`), never by a vehicle or the officer being near.
- Life in the water: `world/aqua.js` (plants under water round the camera, nothing floating on top, eleven schools of five kinds of fish that flee from `ctx.disturbers`, bubbles). Layer 1 only.
- Sound: `footsteps.js` calculates the steps for each ground, `nature.js` plays single bird, night and village calls with quiet between them, `tunes.js` has the music. No steady noise except water close by.

## Interface look

- `game/style.js` holds all CSS, `game/kerala.js` the drawings: caparisoned elephant (`elephant()`), lamp wall (`loadScreen()`, `lightLamps(root, 0..1)`), the signs (arrow, lock, tick) and the Malayalam page names `ML`.
- Menu pages have no background of their own: text and see-through strips over the scene. `Menu.html()` wraps a page in `.page > .in` (`.in` scrolls) and adds the Malayalam name. The focused line carries the arrow.
- Font: Manjari (SIL OFL, `src/fonts`), Latin and Malayalam subsets, bundled so no network is needed.

## Gun fights
- `COVERS` (sandbag walls) and `HIDES` (bushes) in `plan.js` stand in rings round both camps and the old grove. Every thicket in the forest also hides somebody who crouches in it (`ctx.hides`, filled by `vegetation.js`).
- `Officer.hide()` sets `hidden` (crouching in a bush, light off, no shot for 2.5 s). `behindCover()` lets him rise to shoot over a wall while aiming and duck again after (`peek`).
- Gunmen of groups A, B and W are `fatal`: they never surrender, and E from behind kills silently. The driver in Ghat Road and the Contractor can still give up, because the story needs them to talk.
- In a fight everybody takes cover 16 m or more from the officer (`KEEP`) and stays there; a man moves again only when the officer comes too close, sometimes when hit, or after 22 to 40 s, never more than two at a time unless the officer is close. About a third go round the sides once, nobody shoots through a friend, at most three shoot at once (two when few are left), and one walks up to 11 m (`LOOK`) to search when the officer is out of sight.
- `Combat.target()` tells the round aiming ring who it points at. Health bars are part of the `foe` markers in `hud.js`.

## Voices
`tools/voices/lines.mjs` collects every spoken text from the story files and `BARKS`; `tools/voices/make.mjs` records them (its header says how to set it up) into `public/voices/*.mp3` and `src/game/voices.json` (`who|text` -> file, seconds). After changing a line, run it again: only new or changed lines are recorded. `CAST` sets who sounds how; `hm_omega` is only for the officer (`Raghavan`, and `call` for the H shout). `src/game/voices.js` plays them: story lines when the HUD shows them (through a radio filter unless a cutscene runs), shouts from where the person stands. A line and a cutscene shot last at least as long as the recording. Setting: `voice`. Test part: `voices`; every mission part also fails when a spoken line has no recording.
