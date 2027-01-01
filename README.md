# Tusk Heist
A 3D browser game set in Kerala's Western Ghats. Graphics and sound are generated in code, except the jeep, dirt bike and people, which are downloaded models, and the recorded voices (see Credits).

## Watch the trailer
[![Watch the Tusk Heist trailer on YouTube](https://img.youtube.com/vi/X77mxJv4MsU/maxresdefault.jpg)](https://youtu.be/X77mxJv4MsU)

| | |
|---|---|
| ![Village street](docs/images/village.jpg) | ![Elephants in the rice fields at night](docs/images/night-raid.jpg) |
| ![Driving the jeep](docs/images/jeep.jpg) | ![A poacher camp at dusk](docs/images/camp.jpg) |

## Play
    npm install
    npm run dev        # then open http://localhost:5199 and choose Start playing

WASD move, mouse look, Shift sprint, C crouch, right mouse aim, left mouse fire, R nearest road (with the rifle in hand: tap to reload, hold for the road), G switch rifle / torch / empty hands (hold a mouse button to point the torch),
E interact, enter/leave a vehicle or sit down on a bench or chair, F light on/off, H horn/shout, T firecracker (hold: flare), X forest sense, V change view, Space jump or handbrake, ] and [ change clothes, in water Shift+S dive and Shift+W come up,
M map, Esc pause.

## Check
    npm test                        # bot plays every mission (first: npx playwright-core install chromium)
    node tools/perf.mjs --dpr 2     # frame rate, run with nothing else using the GPU
    node tools/bake-terrain.mjs     # rebuild the terrain files

## Documentation
| | |
|---|---|
| [Quickstart](docs/QUICKSTART.md) | Run, build, controls, common problems |
| [System design](docs/SYSTEM_DESIGN.md) | How the game is put together |
| [Development](docs/DEVELOPMENT.md) | Tests, recipes, code style |
| [Architecture](docs/ARCHITECTURE.md) | Module interfaces and details |
| [Security](docs/SECURITY.md) | What is stored, rules, publishing |
| [Abstract](docs/ABSTRACT.md) | Story and idea |
| [Visual prompts](docs/VISUAL_PROMPTS.md) | The video's prompts, adapted |
| [Credits](docs/CREDITS.md) | Models and licences |
| [AGENTS.md](AGENTS.md) | Instructions for AI coding agents |

## Credits

The jeep, dirt bike, officer and poachers are CC BY 4.0 models by Ranger_08, Zaborchik, Pixel_Monster and anandmohan662. Villagers are CC0 models from Mint. See [docs/CREDITS.md](docs/CREDITS.md), including what to check before publishing.

## Licence
The code is under the [MIT licence](LICENSE). It does not cover the models in `public/models`, the font in `src/fonts` and the prompts in `docs/VISUAL_PROMPTS.md`: these keep the terms named in [docs/CREDITS.md](docs/CREDITS.md). The voice recordings may be used like the code.

Want to help? See [CONTRIBUTING.md](CONTRIBUTING.md).
