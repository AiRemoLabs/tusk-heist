# Security

## Summary
A static game with no server code, login, payments, analytics or uploads, and no cookies of its own. The risk is low; what remains is mostly about hosting and dependencies.

Checked on 31 December 2026: `npm audit` found no known vulnerabilities, and the built game requested files only from its own address.

## What the game stores and sends
| | |
|---|---|
| Stored | Progress and settings in `localStorage` (`tusk-heist-save-1`), only in the player's browser. No personal data |
| Sent by the game | Nothing. It only downloads its own files. Fonts are included |
| Sent by the landing page | Nothing by the page itself. The feedback form opens the visitor's own mail app with the message written. Trailer: YouTube is contacted only after a click |
| External links | The Credits page links to Sketchfab, Creative Commons and SMC, opened with `rel="noopener"` |

## Things to know
- **Players can cheat.** Everything runs in their browser, and the test tool `window.__game` is also in the public build. That is harmless in a single-player game. Before adding online scores or multiplayer, remove it and check results on a server.
- **Interface text uses `innerHTML`.** This is safe while all text comes from our own code. If you ever show text from players, a web address or a server, use `textContent` or escape it.
- **Saved data is not checked.** The player can edit it, which affects only their own game. Do not add importing of save files from others without checking them first.
- **`Sdf.eval()`** in `src/actors` is a geometry function, not JavaScript's `eval`.

## Rules for changes
1. Never put passwords, API keys or personal data in the project: everything in `src/` and `public/` becomes public. Vite also puts variables starting with `VITE_` into the public code.
2. Run `npm audit` after changing dependencies and before a release. Keep `package-lock.json`, and use `npm ci` on build machines.
3. Treat downloaded models and tools as untrusted: get them from the original source and run tools outside the project.
4. Do not open the dev server to the network (`--host`). It is for this computer only; publish `dist/`.

## Publishing
Upload only the contents of `dist/`, over HTTPS. Check for stray files first: macOS may leave a `.DS_Store` in `public/`, which gets copied into the build.

```
find public dist -name .DS_Store -delete
```

The build writes this policy and the referrer rule into the pages (`vite.config.js`), because GitHub Pages cannot send headers; there, `frame-ancestors` and `nosniff` do not apply. On another host, send these headers. The game was tested with this Content-Security-Policy (loading, a mission start and voices):

```
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self'; connect-src 'self' blob: data:; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Strict-Transport-Security: max-age=31536000
```
- `youtube-nocookie.com` is for the trailer on the landing page.
- `wasm-unsafe-eval` is needed by the mesh simplifier, `unsafe-inline` for styles by the interface.
- `frame-ancestors 'none'` stops other sites from embedding the game. On a game portal such as itch.io, allow that site instead.

Licences also matter before publishing: see "Before publishing" in [CREDITS.md](CREDITS.md).

## Reporting a problem
Please do not open a public issue. On the project's GitHub page choose *Security > Report a vulnerability*. (Maintainers: switch on "Private vulnerability reporting" in the repository settings.) A report should say what happens, how to repeat it, and in which browser.
