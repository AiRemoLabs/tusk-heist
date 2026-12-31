# System design
The big picture. Exact interfaces and the reasons behind details are in [ARCHITECTURE.md](ARCHITECTURE.md).

## Overview
Tusk Heist is a static website. All game logic runs in the player's browser: no backend, accounts, database or network play.

```
 static files (dist/)            browser
 ┌────────────────────┐   ┌─────────────────────────────────────────┐
 │ code, fonts        │   │ boot ─> world (land, water, plants,     │
 │ models/*.glb       │──>│         buildings) + actors             │
 │ terrain/*.bin      │   │      ─> game (rules, AI, story, sound)  │
 │ voices/*.mp3       │   │      ─> pipeline (light, air, post)     │
 └────────────────────┘   │ save <─> localStorage                   │
                          └─────────────────────────────────────────┘
 made beforehand by tools/: terrain, villager models, voices
```

Two pages: `index.html` is the landing page (`src/landing`, loads none of the game) and `play.html` is the game.

## Technology
| Part | Choice |
|---|---|
| 3D | three.js 0.188, WebGL2, own GLSL shaders |
| Language | Plain JavaScript modules, no framework |
| Build | Vite 8 |
| Interface | HTML and CSS over the canvas |
| Sound | Web Audio: effects and music calculated live, voices recorded beforehand |
| Tests | playwright-core driving a real Chromium |

## Code layers
| Folder | Job | Main files |
|---|---|---|
| `src/core` | The map as data, collision shapes | `layout.js`, `colliders.js` |
| `src/world` | Land, water, waterfall, plants, buildings | `terrain.js`, `water.js`, `vegetation.js`, `settlements.js`, `buildings/` |
| `src/actors` | People, elephants, vehicles, clothes | `people-model.js`, `elephant.js`, `vehicles-model.js`, `models.js` |
| `src/render` | Sun, shadows, sky, mist, final picture | `pipeline.js`, `post.js`, `presets.js` |
| `src/game` | Input, player, physics, AI, missions, interface, sound, save | `game.js` ties it together |

`src/main.js` passes the modules to `src/game/boot.js`, which builds them in order behind the loading screen. The pipeline must exist before other materials compile. Two shared objects connect everything: `ctx` (scene, camera, terrain, sun, wind, colliders) and `G` (the game's state, systems and events).

## One frame
1. `boot.js` measures the time since the last frame (at most 1/20 s).
2. `G.update(dt)`: input, player and vehicles, herds, people, combat, mission, camera, interface, sound.
3. World updates: wind, water, plants.
4. Water mirror and jeep mirror, then `pipeline.render()`: shadows, scene, air, clouds, post effects.

Simulation and drawing are separate, so tests can run the game faster than real time without drawing.

## Main systems
- **Elephants** (`herd.js`): react to noise, light and vehicles; the player steers them, never controls them.
- **Gunmen** (`people.js`): patrol > suspect > fight. They hold cover, keep their distance and search with one man.
- **Vehicles** (`vehicle-physics.js`): own physics with suspension and tyre grip for jeep and dirt bike.
- **Missions** (`missions.js` engine, `story.js` content): nine missions made of stages, each with a goal, a check and possibly a checkpoint.
- **Routes** (`nav.js`, `trail.js`): paths over the road network for traffic and the player's guide line.
- **Voices** (`voices.js`): match a speaker and text to a recording.

| # | Id | Mission |
|---|---|---|
| 1 | `raid` | Night Raid |
| 2 | `dawn` | The Calf at the Ford |
| 3 | `glade` | The Glade |
| 4 | `campA` | Smoke on the Ridge |
| 5 | `informant` | A Word in Town |
| 6 | `chase` | Ghat Road |
| 7 | `campB` | The Depot |
| 8 | `grove` | The Last Tusker |
| 9 | `heist` | The Heist |

## Data
| Data | Where | Made by |
|---|---|---|
| Map: places, roads, river | `src/core/layout.js` | by hand |
| Heights and ground masks | `public/terrain` (12 MB) | `tools/bake-terrain.mjs` |
| Models | `public/models` (17 MB) | downloaded and adapted, see [CREDITS.md](CREDITS.md) |
| Voices | `public/voices` (4 MB), `src/game/voices.json` | `tools/voices/make.mjs` |
| Progress and settings | `localStorage`, key `tusk-heist-save-1` | the game |

The world is 2048 x 2048 m: +x is east, +z is south, units are metres, water level is 0.

## Performance limits
Target: 60 fps at 1440x900 on an Apple M5 Pro, under 700 draw calls and 3.5 million triangles. Repeated things are instanced or merged, and far ones get simpler versions. The market is the heaviest place (about 610 calls, 3.2 million triangles).

## Known limits
- Desktop only: no touch controls, and too heavy for many phones.
- Progress stays in one browser on one computer.
- A new version needs a page reload.
