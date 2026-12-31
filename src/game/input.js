// Keyboard, mouse and injected test input all end up in the same state.
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'KeyC', 'KeyR', 'KeyE', 'KeyF', 'KeyH', 'KeyG', 'KeyT', 'KeyQ', 'Space', 'KeyM', 'KeyV', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter']);
for (const k of ['KeyX', 'BracketLeft', 'BracketRight']) GAME_KEYS.add(k);
// The arrow keys do the same as W, A, S and D.
const ARROW = { KeyW: 'ArrowUp', KeyS: 'ArrowDown', KeyA: 'ArrowLeft', KeyD: 'ArrowRight' };
export function createInput(canvas, isPlaying) {
  const down = new Set(), hits = new Set(), ups = new Set();
  const held = c => down.has(c) || (!!ARROW[c] && down.has(ARROW[c]));
  const inp = {
    dx: 0, dy: 0, locked: false, enabled: true,
    down: held, hit: c => hits.has(c), up: c => ups.has(c),
    axis: (n, p) => (held(p) ? 1 : 0) - (held(n) ? 1 : 0),
    key(c, v) { if (v) { if (!down.has(c)) { down.add(c); hits.add(c); } } else if (down.delete(c)) ups.add(c); },
    tap(c) { hits.add(c); ups.add(c); },
    mouse(dx, dy) { inp.dx += dx; inp.dy += dy; },
    take(c) { const r = hits.has(c); hits.delete(c); return r; },
    clear() { down.clear(); hits.clear(); ups.clear(); inp.dx = inp.dy = 0; },
    endFrame() { hits.clear(); ups.clear(); inp.dx = inp.dy = 0; },
    lock() { try { const p = canvas.requestPointerLock?.(); p?.catch?.(() => {}); } catch { /* not allowed right now */ } },
    unlock() { if (document.pointerLockElement) document.exitPointerLock(); },
  };
  const code = e => e.code === 'ShiftRight' ? 'ShiftLeft' : e.code;
  addEventListener('keydown', e => {
    if (e.target?.tagName === 'INPUT') return;
    if (GAME_KEYS.has(code(e)) && isPlaying() && !e.metaKey && !e.ctrlKey) e.preventDefault();
    if (!e.repeat) inp.key(code(e), true);
  });
  addEventListener('keyup', e => inp.key(code(e), false));
  addEventListener('blur', () => { for (const c of [...down]) inp.key(c, false); });
  canvas.addEventListener('mousedown', e => { if (isPlaying() && !inp.locked) inp.lock(); inp.key('Mouse' + e.button, true); });
  addEventListener('mouseup', e => inp.key('Mouse' + e.button, false));
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('mousemove', e => { if (inp.locked) inp.mouse(e.movementX, e.movementY); });
  document.addEventListener('pointerlockchange', () => { const was = inp.locked; inp.locked = document.pointerLockElement === canvas; if (was && !inp.locked) inp.onUnlock?.(); });
  return inp;
}
