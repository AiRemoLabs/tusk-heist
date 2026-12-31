// Drawings for the interface, all made here as SVG: the caparisoned elephant, the lamp wall of the loading screen, the signs of
// the menus, and the Malayalam names of the pages.
export const ML = { game: 'ആനക്കൊമ്പ്', settings: 'ക്രമീകരണങ്ങൾ', missions: 'ദൗത്യങ്ങൾ', controls: 'നിയന്ത്രണങ്ങൾ', credits: 'കടപ്പാട്', eyes: 'കാഴ്ച', map: 'ഭൂപടം', pause: 'ഇടവേള', failed: 'പരാജയം', complete: 'വിജയം' };
export const ml = k => ML[k] ? `<div class="ml" lang="ml">${ML[k]}</div>` : '';
const uri = s => `url("data:image/svg+xml,${encodeURIComponent(s)}")`, r1 = n => Math.round(n * 10) / 10;

// The flame and bowl of the loading screen's lamps, and the small signs of the menus.
const FLAME = uri(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 30'><path d='M10 1C11 8 17 12 17 19.500A7 8 0 0 1 3 19.500C3 13 9 9 10 1z' fill='#d9531e'/><path d='M10 9C11 14 14.500 16 14.500 20.500A4.500 6 0 0 1 5.500 20.500C5.500 17 9.500 14 10 9z' fill='#f6b73c'/><ellipse cx='10' cy='23' rx='2.400' ry='3.600' fill='#fff3c4'/></svg>`);
const BOWL = uri(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 26'><defs><linearGradient id='b' x2='1'><stop stop-color='#5b3a0e'/><stop offset='.35' stop-color='#d9a441'/><stop offset='.6' stop-color='#a8741f'/><stop offset='1' stop-color='#4a2e0b'/></linearGradient></defs><path d='M2 5C6 17 14 19 20 19S34 17 38 5L30 8H10z' fill='url(#b)'/><path d='M16 19h8l3 6H13z' fill='#7d5216'/><path d='M2 5q18 7 36 0' fill='none' stroke='#f0cd78' stroke-width='1.400'/></svg>`);
const icon = d => uri(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'><path fill-rule='evenodd' d='${d}'/></svg>`), ARROW = icon('M1 8h9V2l9 8-9 8v-6H1z'), TICK = icon('M2 11l3-3 3 3 8-8 2.500 2.500L8 16z'), LOCK = icon('M5 8V6a5 5 0 0 1 10 0v2h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zm2.200 0h5.600V6a2.800 2.800 0 0 0-5.600 0zM10 11a1.600 1.600 0 0 0-.8 3v2h1.600v-2a1.600 1.600 0 0 0-.8-3z');
export const DROPS = `--flame:${FLAME};--bowl:${BOWL};--arrow:${ARROW};--tick:${TICK};--lock:${LOCK}`;

// The gold forehead cloth of a temple elephant: rows of domed bosses inside a shield that runs down the trunk.
const half = y => { const P = [[78, 50], [100, 66], [128, 71], [158, 64], [190, 49], [225, 36], [262, 27], [300, 18], [330, 8], [342, 0]]; let i = 1; while (i < P.length - 1 && y > P[i][0]) i++; const [a, b] = [P[i - 1], P[i]], t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0]))), s = t * t * (3 - 2 * t); return a[1] + (b[1] - a[1]) * (t * .6 + s * .4); };
function caparison() {
  const edge = d => { const L = [], R = []; for (let y = 78; y <= 342; y += 6) { const w = half(y) + d; L.push([200 - w, y]); R.unshift([200 + w, y]); } return `M${L.map(p => p.map(r1).join(' ')).join('L')}L200 ${346 + d}L${R.map(p => p.map(r1).join(' ')).join('L')}Q200 ${62 - d} ${r1(200 - half(78) - d)} 78Z`; };
  const big = [[104, 15], [139, 19], [178, 16], [211, 13], [239, 11], [264, 9], [286, 7.5], [305, 6]], out = [], boss = (x, y, r) => out.push(`<circle cx="${r1(x)}" cy="${r1(y)}" r="${r}" fill="url(#boss)"/>`);
  for (let y = 84; y < 326; y += 8.6) { const w = half(y) - 5; for (const s of [-1, 1]) boss(200 + s * w, y, 3.7); }
  for (let y = 88, k = 0; y < 300; y += 9.4, k++) for (let x = (k % 2) * 5.4; x < half(y) - 13; x += 10.8) if (!big.some(([by, br]) => Math.hypot(x, y - by) < br + 5.5)) { boss(200 + x, y, 4.3); if (x) boss(200 - x, y, 4.3); }
  for (const [y, r] of big) out.push(`<circle cx="200" cy="${y}" r="${r + 2.4}" fill="#7a1f14"/><circle cx="200" cy="${y}" r="${r}" fill="url(#boss)"/>${r > 10 ? `<circle cx="200" cy="${y}" r="${r * .45}" fill="url(#boss)" stroke="#8a5a14" stroke-width=".8"/>` : ''}`);
  return `<path d="${edge(7)}" fill="#8f2417"/><path d="${edge(3.5)}" fill="#1f5a3f"/><path d="${edge(0)}" fill="url(#gold)"/>${out.join('')}<path d="M193 344l7 26 7-26z" fill="#8f2417"/><circle cx="200" cy="345" r="6" fill="url(#boss)"/>`;
}
// A round fan of peacock feathers, held up on both sides of the elephant.
function fan(x) {
  const eyes = Array.from({ length: 18 }, (_, i) => { const a = i / 18 * 360; return `<g transform="rotate(${a})"><path d="M-9 -30 0 -62 9 -30z" fill="#1d5c46"/><ellipse cy="-51" rx="8" ry="10.500" fill="#2f8a5b"/><ellipse cy="-50" rx="5.400" ry="7" fill="#c9962f"/><ellipse cy="-49" rx="3.400" ry="4.600" fill="#1b3f7a"/></g>`; }).join('');
  return `<g transform="translate(${x} 74)"><path d="M-3 30h6l1 376h-8z" fill="url(#pole)"/><circle r="61" fill="#143a2e"/>${eyes}<circle r="33" fill="#7a1f14"/><circle r="29" fill="url(#gold)"/><circle r="20" fill="#7a1f14"/><circle r="15" fill="url(#boss)"/></g>`;
}
const flip = s => s + `<g transform="matrix(-1 0 0 1 400 0)">${s}</g>`;
export function elephant() {
  const spots = Array.from({ length: 46 }, (_, i) => { const a = i * 2.4, r = 4 + (i * 7) % 34; return `<circle cx="${r1(38 + Math.cos(a) * r * .8)}" cy="${r1(205 + Math.sin(a) * r * 1.3)}" r="${r1(.8 + (i % 4) * .5)}"/>`; }).join('');
  return `<svg class="ele" viewBox="-58 0 516 480" role="img" aria-label="An elephant in festival dress"><defs>
<radialGradient id="boss" cx=".36" cy=".3" r=".8"><stop stop-color="#fff6cf"/><stop offset=".28" stop-color="#f2cf6c"/><stop offset=".7" stop-color="#b98220"/><stop offset="1" stop-color="#6d4509"/></radialGradient>
<linearGradient id="gold" x2="1" y2="1"><stop stop-color="#f0cf72"/><stop offset=".5" stop-color="#b8832a"/><stop offset="1" stop-color="#e2b953"/></linearGradient>
<linearGradient id="pole" x2="1"><stop stop-color="#6d4509"/><stop offset=".4" stop-color="#e8c264"/><stop offset="1" stop-color="#6d4509"/></linearGradient>
<linearGradient id="skin" x2="1"><stop stop-color="#4b3830"/><stop offset=".5" stop-color="#5e483d"/><stop offset="1" stop-color="#4b3830"/></linearGradient>
<linearGradient id="ear" x1="1" x2="0" y2="1"><stop stop-color="#33251f"/><stop offset=".6" stop-color="#4d3930"/><stop offset="1" stop-color="#9a6a57"/></linearGradient>
<linearGradient id="tusk" x1="1" x2="0" y2="1"><stop stop-color="#c9ad7c"/><stop offset=".35" stop-color="#fff4d8"/><stop offset="1" stop-color="#e6cf9f"/></linearGradient></defs>
${fan(8)}${fan(392)}
<path class="body" d="M70 480C70 380 96 300 200 300S330 380 330 480z" fill="#2a1d18"/>
${flip(`<path d="M126 92C88 58 26 62 6 104C-10 142 0 206 24 246C40 270 66 268 84 250C108 228 124 196 128 170z" fill="url(#ear)" stroke="#7d5c4d" stroke-width="1.600"/><path d="M106 110C74 92 40 100 30 132M100 140C74 130 50 148 46 184M100 168C84 172 70 190 66 220" fill="none" stroke="#2a1d18" stroke-width="2.400" stroke-linecap="round" opacity=".55"/><g fill="#d79a83" opacity=".6">${spots}</g>`)}
${flip(`<path d="M146 262C128 304 104 344 60 372C54 377 57 384 65 382C118 372 154 330 172 276z" fill="url(#tusk)" stroke="#8a6c3d" stroke-width="1.200"/><g fill="none" stroke="url(#gold)" stroke-width="7"><path d="M134 288l24 16M116 316l22 18"/></g>`)}
<path d="M200 62C186 38 132 34 116 78C102 116 106 160 118 198C128 232 142 252 150 286C158 322 164 366 164 410C164 442 176 462 200 462S236 442 236 410C236 366 242 322 250 286C258 252 272 232 282 198C294 160 298 116 284 78C268 34 214 38 200 62z" fill="url(#skin)" stroke="#8a6757" stroke-width="1.800"/>
<g fill="none" stroke="#2a1d18" stroke-width="2.200" stroke-linecap="round" opacity=".6">${[372, 386, 400, 414, 428, 441].map(y => `<path d="M170 ${y}q30 10 60 0"/>`).join('')}</g>
<path d="M184 454q16 12 32 0" fill="none" stroke="#c08a76" stroke-width="5" stroke-linecap="round"/>
${flip(`<path d="M116 186q12 -12 25 1q-12 10 -25 -1z" fill="#1a0f0b"/><circle cx="129" cy="186.500" r="4.600" fill="#b8742a"/><circle cx="129" cy="186.500" r="2.400" fill="#120a07"/><circle cx="127.600" cy="185" r="1.100" fill="#fff"/><path d="M112 180q16 -14 32 4M114 196q14 8 27 0" fill="none" stroke="#2a1d18" stroke-width="2" stroke-linecap="round"/>`)}
${caparison()}</svg>`;
}

// The loading screen: a temple wall of oil lamps that are lit from the elephant outwards as the game gets ready.
const ROWS = 7, COLS = 19;
export function loadScreen() {
  const lamps = []; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) lamps.push({ r, c, d: Math.hypot((c - (COLS - 1) / 2) * .8, (r - 3.4) * 1.1) + ((r * 7 + c * 3) % 5) * .12 });
  const rank = new Map([...lamps].sort((a, b) => a.d - b.d).map((l, i) => [l, i]));
  return `<div class="wall" aria-hidden="true">${lamps.map(l => `<i data-n="${rank.get(l)}" class="f${(l.r * 5 + l.c * 3) % 4}"><b></b></i>`).join('')}</div><div class="glow"></div>${elephant()}<div class="foot"><div class="ml" lang="ml">${ML.game}</div><h1>Tusk Heist</h1><div class="weave"><i></i></div><div class="st" role="status">Starting</div></div>`;
}
export function lightLamps(root, k) {
  root.querySelector('.weave i').style.transform = `scaleX(${k})`; root.querySelector('.glow').style.opacity = .15 + .85 * k;
  for (const e of root.querySelectorAll('.wall i')) e.classList.toggle('lit', +e.dataset.n < k * ROWS * COLS + 6);
}
