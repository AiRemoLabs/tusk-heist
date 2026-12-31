// Collects everything that is spoken in the game: story lines, shouts of gunmen and villagers, and the officer's calls.
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), read = f => fs.readFileSync(path.join(root, 'src/game', f), 'utf8');
export const CALLS = ['Hey! Hey! Go on!', 'Hoy! Hoy! Move!', 'Hey! Go! Go back!'];
export function lines() {
  const out = new Map(), add = (who, text) => out.set(who + '|' + text, { who, text }), un = s => new Function('return ' + s)();
  for (const f of ['story.js', 'story-tools.js', 'missions.js']) for (const m of read(f).matchAll(/(?:say\(|(?:say|intro|ford|home): \[|\[\d, )'([A-Za-z]+)', ('(?:[^'\\]|\\.)*')/g)) add(m[1], un(m[2]));
  const p = read('people.js'), B = un('(()=>{' + p.match(/const BARKS = \{[\s\S]*?\n\};/)[0] + p.match(/BARKS\.hit = .*/)[0] + p.match(/BARKS\.sell = .*/)[0] + 'return BARKS})()');
  for (const k in B) for (const t of B[k]) for (const who of k === 'hit' || k === 'sell' ? ['man0', 'man1', 'woman0', 'woman1'] : ['gun0', 'gun1', 'gun2', 'Driver', 'Contractor']) add(who, t);
  for (const t of CALLS) add('call', t); return [...out.values()];
}
