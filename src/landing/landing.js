// The landing page. It loads none of the game: that starts on play.html.
import { PLACES, ROADS, RIVER, LAKE, FALLS, samplePath } from '../core/layout.js';
import { EMAIL, VIDEO } from './config.js';
import { desktop } from './device.js';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Play: the page closes into the colour of the loading screen, then the game's own page takes over.
for (const a of $$('[data-play]')) {
  if (!desktop) { a.href = '#desktop'; a.textContent = a.classList.contains('small') ? 'Desktop only' : 'Play on desktop'; continue; }
  a.addEventListener('click', e => {
    if (calm || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return; e.preventDefault();
    const r = a.getBoundingClientRect(), w = $('.wipe'); w.style.setProperty('--x', `${r.left + r.width / 2}px`); w.style.setProperty('--y', `${r.top + r.height / 2}px`); w.classList.add('go'); setTimeout(() => { location.href = a.href; }, 520);
  });
}
addEventListener('pageshow', () => $('.wipe').classList.remove('go')); // back from the game
if (!desktop) $('[data-device]').textContent = 'You need a computer to play for now. Mobile version launching soon.';

// At the very top the menu bar is clear and leaves out the name, which stands there large already. It fills before the title slides under it.
const bar = () => $('.nav').classList.toggle('solid', scrollY > 8);
addEventListener('scroll', bar, { passive: true }); bar();

// The address and the trailer come from .env. What needs a missing one is hidden.
for (const e of document.querySelectorAll('[data-needs]')) e.hidden = !{ email: EMAIL, video: VIDEO }[e.dataset.needs];
$('#film').disabled = !VIDEO; if (VIDEO) $('#watch').href = `https://youtu.be/${VIDEO}`;
for (const a of document.querySelectorAll('.mail')) if (EMAIL) { a.href = `mailto:${EMAIL}`; a.textContent = EMAIL; }

// Nothing is loaded from YouTube before the click. YouTube refuses to play without a referrer.
$('#film').addEventListener('click', () => { const f = document.createElement('iframe'); f.src = `https://www.youtube-nocookie.com/embed/${VIDEO}?autoplay=1&rel=0`; f.title = 'Tusk Heist trailer'; f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin'; $('.film').replaceChildren(f); f.focus(); });

// The map.
const NS = 'http://www.w3.org/2000/svg', chart = $('#chart'), put = (tag, at, to = chart) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); to.append(e); return e; };
const line = (pts, cls, w) => put('path', { d: 'M' + samplePath(pts, 10).map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L'), class: cls, 'stroke-width': w });
const SPOTS = [
  ['Thekkumala village', PLACES.village, 'Tiled houses, winding lanes and people who have not slept in a week.'],
  ['The farms', PLACES.farms, 'Rice and plantain. This is where the herds come down at night.'],
  ['Karimpuzha town', PLACES.town, 'A busy market, and a tea stall where Suku hears everything.'],
  ['The sanctuary', PLACES.sanctuary, 'High grass across the river. Home, for the elephants.'],
  ['The waterfall', FALLS, 'It ends in a pool you can swim in.'],
  ['The viewpoint', PLACES.viewpoint, 'Twelve hairpins up, with the whole range below.'],
  ['The old grove', PLACES.grove, 'Karimala, the last great tusker, walks here.'],
];
line(RIVER.points, 'water', RIVER.width * 1.5); put('circle', { cx: LAKE.x, cy: LAKE.z, r: LAKE.r, class: 'lake' }); line([...FALLS.channel], 'water', 12);
for (const r of ROADS) line(r.points, r.kind, r.kind === 'tar' ? 11 : 7);
const pins = SPOTS.map(([, p]) => put('circle', { cx: p.x, cy: p.z, r: 20, class: 'pin' })), ring = put('circle', { r: 46, class: 'ring' }), tag = put('text', { class: 'tag' }), list = $('#places');
const show = i => { const [name, p, say] = SPOTS[i], left = p.x > 200; tag.setAttribute('x', p.x + (left ? -66 : 66)); tag.setAttribute('y', p.z + 18); tag.setAttribute('text-anchor', left ? 'end' : 'start'); tag.textContent = name; ring.setAttribute('cx', p.x); ring.setAttribute('cy', p.z); pins.forEach((e, k) => e.classList.toggle('on', k === i)); $('#about').textContent = say; [...list.children].forEach((e, k) => e.firstChild.setAttribute('aria-pressed', k === i)); };
SPOTS.forEach(([name], i) => { const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.onclick = () => show(i); pins[i].onclick = () => show(i); li.append(b); list.append(li); }); show(3);

$('#share').addEventListener('click', async e => { const url = location.href.split('#')[0], b = e.currentTarget; try { if (!desktop && navigator.share) await navigator.share({ title: 'Tusk Heist', url }); else { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; } } catch (x) { if (x.name !== 'AbortError') b.textContent = url; } });
if (!desktop) $('#share').textContent = 'Send the link to my computer';

// Feedback. Opens the visitor's mail app with the message written, so nothing passes through another service.
const form = $('#feedback'), note = $('#note');
note.textContent = 'Opens your mail app with the message written to';
// Copies the address beside it and shows a tick. If the browser refuses, the address is selected, ready to copy by hand.
for (const b of document.querySelectorAll('.copy')) b.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(EMAIL); b.classList.add('done'); $('#said').textContent = 'Email address copied'; } catch { getSelection().selectAllChildren(b.previousElementSibling); return; }
  clearTimeout(b.t); b.t = setTimeout(() => { b.classList.remove('done'); $('#said').textContent = ''; }, 2000);
});
const wrong = (id, text) => { $(`#${id}-err`).textContent = text; $(`#${id}`).setAttribute('aria-invalid', !!text); return !!text; };
const check = id => { const e = $(`#${id}`), v = e.value.trim(); return id === 'email' ? wrong(id, !v ? 'Enter your email so we can reply.' : e.validity.valid ? '' : 'This does not look like an email address.') : wrong(id, v ? '' : 'Write your comment first.'); };
for (const id of ['email', 'comment']) $(`#${id}`).addEventListener('input', () => { if ($(`#${id}`).getAttribute('aria-invalid') === 'true') check(id); });
const mail = (kind, email, comment) => `mailto:${EMAIL}?subject=${encodeURIComponent(`Tusk Heist: ${kind}`)}&body=${encodeURIComponent(`${comment}\n\nReply to: ${email}`)}`;
form.addEventListener('submit', e => {
  e.preventDefault(); const bad = ['email', 'comment'].filter(check); if (bad.length) return $(`#${bad[0]}`).focus();
  const d = new FormData(form); location.href = mail(d.get('kind'), d.get('email').trim(), d.get('comment').trim());
  note.textContent = 'Press send in your mail app to finish. If it did not open, write to';
});
