# AGENTS.md
Instructions for AI coding agents working on Tusk Heist, a 3D browser game (three.js, WebGL2, Vite, plain JavaScript). No backend.

## Read first
- `docs/SYSTEM_DESIGN.md`: the big picture
- `docs/ARCHITECTURE.md`: module interfaces and why things are as they are. Read the section on what you are changing
- `docs/DEVELOPMENT.md`: tests and recipes
- `docs/SECURITY.md`, `docs/CREDITS.md`: before adding dependencies, downloads or anything public
- `docs/ABSTRACT.md`: story and tone

## Commands
```
npm install
npm run dev                      # http://localhost:5199; may already be running. No hot reload
npm run build                    # writes dist/
npm test                         # every test part
node tools/play.mjs fight campA  # test parts; no names = everything
node tools/perf.mjs --dpr 2      # frame rate, with nothing else running
node tools/shot.mjs <url> <out.png>   # the game is at /play.html
node tools/bake-terrain.mjs      # after changing ROADS, PLACES, RIVER or FALLS in src/core/layout.js
```

## Rules
- Test what you change, using the table in `docs/DEVELOPMENT.md`. For visual changes, take a screenshot and look at it.
- Do not edit source files while tests, screenshots or performance runs are going.
- If a test fails, find out why. Change a check only when the wanted behaviour changed.
- Keep the main view under 700 draw calls and 3.5 million triangles.
- The pipeline must be created before any other material compiles. A lit material may use about 10 textures of its own.
- `+x` east, `+z` south, metres; actors face `+z` at rotation 0.
- New or changed spoken text needs a recording (`tools/voices/make.mjs`).
- No secrets or personal data in the project. No text from outside in `innerHTML`.
- No new dependency, model or sound without checking its licence and adding it to `docs/CREDITS.md`.
- Commit or push only when asked. Do not delete files you did not create.
- Update the docs when behaviour changes.

## Decisions already made (do not undo without asking)
- The village follows the "winding streets" plan the owner chose from five drawings.
- Villagers are frightened only by being touched, not by vehicles passing near.
- Poachers in camps and the grove never surrender. The Ghat Road driver and the Contractor can, because the story needs them to talk.
- Gunmen mostly hold their place and keep their distance. A red aiming ring always means a hit, with at most four bullets to kill a poacher.
- The officer's voice is used by nobody else.
- No constant background noise, and nothing floating on the water.
- Menus have no background panel: text and strips over the scene, in the Kerala style.

## Where to look
| Topic | File |
|---|---|
| Landing page | `index.html`, `src/landing/` (the game is `play.html`) |
| Map | `src/core/layout.js`, `src/world/buildings/plan.js` |
| Missions | `src/game/story.js`, `src/game/missions.js` |
| Villagers and gunmen | `src/game/people.js` |
| Player | `src/game/officer.js`, `src/game/swim.js`, `src/game/combat.js` |
| Vehicles | `src/game/vehicles.js`, `src/game/vehicle-physics.js` |
| Menus and HUD | `src/game/menu.js`, `src/game/hud.js`, `src/game/style.js` |
| Sound and voices | `src/game/audio.js`, `src/game/voices.js` |
| Light and picture | `src/render/pipeline.js`, `src/render/presets.js` |
