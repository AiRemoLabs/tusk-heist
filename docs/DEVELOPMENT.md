# Development
Start with [QUICKSTART.md](QUICKSTART.md), then [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md). Details per module: [ARCHITECTURE.md](ARCHITECTURE.md).

## Folders
| Folder | Contents |
|---|---|
| `src/` | The game |
| `public/` | Files copied unchanged into the build: models, terrain, voices |
| `tools/` | Tests, screenshots, and scripts that make the data |
| `dev/` | Test pages for single modules, such as `/dev/actors.html` |
| `docs/` | Documentation |
| `shots/` | Screenshots; not needed by the game |
| `dist/` | The build, replaced by every `npm run build` |

## Everyday work
1. `npm run dev`, change code, reload the page.
2. Look at the result, in the game or with a screenshot.
3. Run the test parts that touch your change.
4. `npm run build` before sharing.

There is no linter or type checker. How to send in a change: [CONTRIBUTING.md](../CONTRIBUTING.md).

## Tests
Install the test browser once: `npx playwright-core install chromium` (or name your own Chrome in `CHROME_PATH`). A graphics card is needed. `play.mjs` starts the dev server if it is not running; for the other tools start it yourself. `npm test` is the same as `node tools/play.mjs`. The tests load source files, so they need the dev server, not a finished build.

```
node tools/play.mjs                    # all parts: features and all nine missions
node tools/play.mjs fight campA        # only these parts
node tools/play.mjs raid --all         # list every check, not only failures
node tools/perf.mjs --dpr 2            # frame rate; close other heavy programs, plug in
node tools/shot.mjs http://localhost:5199/play.html out.png --wait 1000
node tools/multi.mjs jobs.mjs outDir   # several photos from one page load
```
A bot plays with real key and mouse input. Do not edit source files while tests run.

| You changed | Run |
|---|---|
| Vehicles | `vehicles chase climb descent` |
| Gunmen, weapons | `fight campA campB grove` |
| Menus, settings | `ui controls eyes` |
| Village, market | `village streets market calm southroad` |
| Swimming, clothes, views | `swim dress views` |
| Story text, voices | `voices` and the mission |
| Shared code (`game.js`, `officer.js`, `layout.js`) | everything |

## Recipes
**Landing page.** `index.html` with `src/landing/`; the game itself is `play.html`. Pictures in `src/landing/img` are taken in the game. Phones and tablets (no mouse, see `device.js`) cannot start the game and are told that a mobile version comes later.

**Settings.** Copy `.env.example` to `.env` and fill in the feedback address and the trailer link, then restart `npm run dev`. `.env` is not in git, so a host that builds the site needs the same two variables. They end up in the public page: no secrets. What needs a missing one is hidden.

**Publishing.** `.github/workflows/publish.yml` builds the site and puts it on GitHub Pages. It starts only by hand: *Actions > publish > Run workflow*. Once, an admin sets *Settings > Pages > Source* to *GitHub Actions* and adds the two values of `.env` under *Settings > Secrets and variables > Actions > Variables*. Read "Before publishing" in [CREDITS.md](CREDITS.md) first.

**Feedback form.** Opens the visitor's mail app with the message written to `VITE_EMAIL`. The visitor sends it, and no other service is involved.

**Roads or places.** Edit `ROADS` or `PLACES` in `src/core/layout.js`, then run `node tools/bake-terrain.mjs`. It must end with "terrain is valid". Test the missions that use the road.

**Mission.** Add or change a stage in `src/game/story.js`; helpers are in `story-tools.js`. In the browser console: `__game.startMission('campA', 1)` starts at a stage, `__game.completeObjective()` skips one, `__game.god()` makes you unhurtable.

**Spoken line.** Change the text in `story.js`, or `BARKS` in `people.js`, then record it with `node tools/voices/make.mjs <folder>`. The header of that file explains the one-time setup (a few GB of models, outside the project). Only new or changed lines are recorded. Without a recording the text still shows, but the mission's test fails.

**Setting.** Add the default in `save.js`, the control in `Menu.settings()` in `menu.js`, and any immediate effect in `G.setSetting` in `game.js`.

**Downloaded model or sound.** Check that its licence allows use, and add it to [CREDITS.md](CREDITS.md) and the Credits page in `menu.js`.

## Code style
- Plain modules, no new dependency without a good reason.
- Compact code; comments say why, not what.
- Metres, seconds and radians. Everything faces +z at rotation 0.
- No `Math.random()` for where things stand in the world: the map must be the same each time.
