# Quickstart

## You need
- Node.js 20.19+, or 22.12 and newer (made with Node 24)
- A desktop browser with WebGL2, a real graphics card, keyboard and mouse. There are no touch controls.

## Run it
```
npm install
npm run dev
```
Open **http://localhost:5199** (the landing page) and choose *Start playing*, or go straight to **http://localhost:5199/play.html**. Wait for the lamps to light, and choose *Begin the story* or *Free roam*.
The feedback address and trailer link come from `.env`: copy `.env.example` to `.env` and fill it in. The game runs without it.
Hot reload is off: after changing code, reload the page.

## Build it
```
npm run build          # writes dist/ (about 35 MB, 22 MB zipped)
npx vite preview       # try the build; open the address it prints
```
`dist/` is a static website: upload its contents to any web host. Opening `index.html` by double-click does not work, it needs a server.
Read [SECURITY.md](SECURITY.md) and "Before publishing" in [CREDITS.md](CREDITS.md) first.

## Controls
| Key | Action |
|---|---|
| W A S D or arrows | Move, drive |
| Mouse | Look |
| Shift | Sprint |
| C | Crouch; hides you in bushes and behind walls |
| Right / left mouse | Aim / fire, or point the torch |
| R | Go to the nearest road, on foot or in a vehicle. With the rifle in hand, tap to reload and hold for the road |
| G | Rifle, torch, empty hands |
| E | Interact, enter or leave a vehicle, sit, silent kill from behind |
| F | Light on or off |
| H | Shout on foot, horn in a vehicle |
| T | Tap: firecracker. Hold: flare |
| X | Forest sense |
| Space | Jump, or handbrake |
| V | Change the view |
| [ and ] | Change clothes |
| Shift+S / Shift+W in water | Dive / come up |
| M / Esc | Map / pause |

## If something goes wrong
| Problem | Try |
|---|---|
| Port 5199 is in use | The game is probably already running: open the address. Otherwise close the other program |
| Slow | Settings > Picture quality > Medium or Low, or open `/play.html?quality=low`. Plug in the laptop |
| No sound | Click once in the page (browsers need that), then check Volume and Voices in Settings |
| Start from zero | Delete `tusk-heist-save-1` from the browser's local storage (also clears settings) |
