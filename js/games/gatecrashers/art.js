// Everything drawn that is not a monster: the signs, and the castle at night. All of it is our own fixed markup.
// What comes from the partner only ever chooses between these drawings, after vet.js.

export const INK = '#1b1636';

// ---------------------------------------------------------------- signs (viewBox 0 0 24 24, currentColor)

const sign = (inner) => `<svg class="gc-sign" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.300" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const solid = (d) => `<path d="${d}" fill="currentColor" stroke="none"/>`;
const HEART = 'M12 20.800C4.600 15.300 2.300 11.700 2.300 8.300C2.300 5.300 4.600 3.300 7.200 3.300C9.300 3.300 11 4.500 12 6.500C13 4.500 14.700 3.300 16.800 3.300C19.400 3.300 21.700 5.300 21.700 8.300C21.700 11.700 19.400 15.300 12 20.800Z';
export const SIGNS = {
  sword: sign(`${solid('M21.500 2.500L20 9.200L11.200 18L6 12.800L14.800 4Z')}<path d="M4 11.500L12.500 20M7.300 16.700L3 21" stroke-width="2.800"/>`),
  heart: sign(solid(HEART)),
  // what a monster can do
  grow: sign('<path d="M12 21.500V9.500M12 14.500C12 9.500 8.500 7 3.500 7C3.500 12 7 14.500 12 14.500ZM12 10.500C12 6 15 3 20.500 3C20.500 8 17.500 10.500 12 10.500Z"/>'),
  charge: sign(solid('M14 1.800L4.500 13.500H10.800L9 22.200L19.500 9.500H13Z')),
  drum: sign('<path d="M4 9.500V16.500C4 18.500 7.500 20.500 12 20.500S20 18.500 20 16.500V9.500M4 9.500C4 11.500 7.500 13.300 12 13.300S20 11.500 20 9.500S16.500 5.800 12 5.800S4 7.500 4 9.500ZM8.500 13V20M15.500 13V20M2.500 2.500L9 8.500M21.500 2.500L15 8.500"/>'),
  ox: sign('<path d="M3.500 3.500C2.500 8.500 5 10.800 8.500 11M20.500 3.500C21.500 8.500 19 10.800 15.500 11M8 9.500H16L15.200 17.500C14.800 21 9.200 21 8.800 17.500ZM10.500 17.500V17.600M13.500 17.500V17.600"/>'),
  split: sign('<path d="M2.500 12H8.500L14 6H20.500M8.500 12L14 18H20.500M17.500 2.800L21 6L17.500 9.200M17.500 14.800L21 18L17.500 21.200"/>'),
  howl: sign('<path d="M3 9.500V14.500H7L12.500 19.500V4.500L7 9.500ZM16 9C17.300 10.700 17.300 13.300 16 15M19 6C21.800 9.300 21.800 14.700 19 18"/>'),
  over: sign('<path d="M2.800 18.500C4 8 13.500 4.500 20 12.500M20.800 5.500V13.200H13.200"/>'),
  inn: sign('<path d="M5 8.500H15.500V18.500C15.500 20 14.500 21 13 21H7.500C6 21 5 20 5 18.500ZM15.500 11H18C19.600 11 20.500 12 20.500 13.500V14.500C20.500 16 19.600 17 18 17H15.500M8.500 12V17M12 12V17"/><path d="M5 8.500C3 6 6 3 8 4.500C9 2 13 2 13.500 4.500C16 4 17 7 15.500 8.500"/>'),
  heal: sign(solid('M8.800 2.800H15.200V8.800H21.200V15.200H15.200V21.200H8.800V15.200H2.800V8.800H8.800Z')),
  boom: sign('<circle cx="10" cy="14.500" r="7" fill="currentColor"/><path d="M15 9.500L17.500 7M17.500 7C17.500 4 20 3.500 21.500 4.500M20.500 9L21.800 9.800"/>'),
  eat: sign('<path d="M2.500 8.500C7 3 17 3 21.500 8.500L18.300 9.300L16.800 14.500L14.200 9.300H9.800L7.200 14.500L5.700 9.300ZM5 16.500C8.500 21.500 15.500 21.500 19 16.500"/>'),
  hearts: sign(`<g transform="translate(-.5 6.500) scale(.62)">${solid(HEART)}</g><g transform="translate(9.500 1) scale(.62)">${solid(HEART)}</g>`),
  // everything else
  crown: sign(solid('M2.500 19L4 6.500L8.800 11.500L12 4L15.200 11.500L20 6.500L21.500 19Z')),
  tick: sign('<path d="M4 12.800L9.800 18.500L20.500 6" stroke-width="3.400"/>'),
  ask: sign('<path d="M7 13V6.800C7 4.700 9.600 4.700 9.600 6.800V11.500M9.600 11V4.600C9.600 2.500 12.200 2.500 12.200 4.600V11M12.200 11V5.600C12.200 3.500 14.800 3.500 14.800 5.600V12M14.800 11.500V8C14.800 6 17.400 6 17.400 8V14.500C17.400 18.700 15.200 21.500 11.600 21.500C8.400 21.500 6.700 19.700 5.300 17L3.200 13C2.500 11.300 4.600 10.300 5.700 11.800L7 14" stroke-width="1.900"/>'),
  leave: sign('<path d="M12.500 3.500H4.500V20.500H12.500M9 12H21M17 8L21 12L17 16"/>'),
  fast: sign(solid('M2.500 5L12 12L2.500 19ZM12 5L21.500 12L12 19Z')),
  skip: sign(`${solid('M4 5L15 12L4 19Z')}<path d="M18.500 5.500V18.500" stroke-width="3"/>`),
  swap: sign('<path d="M4 8.500H19M15 4.500L19 8.500L15 12.500M20 15.500H5M9 11.500L5 15.500L9 19.500"/>'),
};

// ---------------------------------------------------------------- the castle at night

const rand = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const r1 = (v) => Math.round(v * 10) / 10;

/** Pines in a row, each with its own height. */
function pines(y, from, to, size, seed) {
  const r = rand(seed);
  let d = '';
  for (let x = from; x < to;) {
    const w = size * (0.7 + r() * 0.6), h = w * (1.5 + r() * 0.7);
    d += `M${r1(x)} ${y}L${r1(x + w * .3)} ${r1(y - h * .4)}H${r1(x + w * .16)}L${r1(x + w * .38)} ${r1(y - h * .72)}H${r1(x + w * .28)}L${r1(x + w / 2)} ${r1(y - h)}L${r1(x + w * .72)} ${r1(y - h * .72)}H${r1(x + w * .62)}L${r1(x + w * .84)} ${r1(y - h * .4)}H${r1(x + w * .7)}L${r1(x + w)} ${y}Z`;
    x += w * 0.78;
  }
  return d;
}
function stars(n, w, h, seed) {
  const r = rand(seed);
  return Array.from({ length: n }, () => `<circle cx="${r1(r() * w)}" cy="${r1(r() ** 1.3 * h)}" r="${r1(1 + r() * 1.8)}" opacity="${r1(0.4 + r() * 0.6)}"/>`).join('');
}

/** Outside: night, pines, cold ground. The far end is at the top. */
export const OUTSIDE = `<svg viewBox="0 0 800 600" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
<rect width="800" height="600" fill="#1c2358"/><g fill="#dfe6ff">${stars(60, 800, 130, 21)}</g>
<circle cx="660" cy="62" r="34" fill="#fbf3d3"/><g fill="#d8cfae"><circle cx="650" cy="52" r="7"/><circle cx="672" cy="74" r="5"/><circle cx="668" cy="50" r="3.500"/></g>
<path d="${pines(168, -30, 830, 62, 4)}" fill="#232a63"/><path d="${pines(196, -50, 850, 84, 9)}" fill="#182050"/>
<path d="M0 190C220 172 560 176 800 192V600H0Z" fill="#2a3a78"/><path d="M0 190C220 172 560 176 800 192V202C560 186 220 182 0 200Z" fill="#3d5196"/>
<g fill="none" stroke="#1f2b60" stroke-width="5" stroke-linecap="round" opacity=".8">${(() => { const r = rand(33); return Array.from({ length: 34 }, () => { const x = r1(r() * 790), y = r1(230 + r() * 350); return `<path d="M${x} ${y}l-5 -10M${x + 6} ${y}v-13M${x + 12} ${y}l5 -9"/>`; }).join(''); })()}</g></svg>`;

const LIGHTS = ['#ff6f91', '#ffd166', '#5fe0c1', '#7db4ff', '#ff9f5a', '#c89bff'];
/** Coloured lamps on a string, hanging between x = 0 and 800. */
function garland(y, dips, seed) {
  const w = 800 / dips, r = rand(seed);
  let line = `M0 ${y}`, lamps = '';
  for (let i = 0; i < dips; i++) {
    line += `Q${r1((i + .5) * w)} ${y + 56} ${r1((i + 1) * w)} ${y}`;
    for (let k = 1; k < 6; k++) { const t = k / 6, x = r1((i + t) * w), ly = r1(y + 2 * t * (1 - t) * 56); const c = LIGHTS[Math.floor(r() * LIGHTS.length)]; lamps += `<circle cx="${x}" cy="${ly + 9}" r="17" fill="${c}" opacity=".22"/><path d="M${x - 6} ${ly + 3}H${x + 6}L${x + 7} ${ly + 11}Q${x} ${ly + 21} ${x - 7} ${ly + 11}Z" fill="${c}" stroke="${INK}" stroke-width="2.500"/>`; }
  }
  return `<path d="${line}" fill="none" stroke="${INK}" stroke-width="4"/>${lamps}`;
}

/** Inside: the hall during the party. The far end, with the lamps, is at the bottom. */
export const INSIDE = `<svg viewBox="0 0 800 600" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
<defs><pattern id="gc-tiles" width="100" height="100" patternUnits="userSpaceOnUse"><rect width="100" height="100" fill="#a4583f"/><path d="M0 0H50V50H0ZM50 50H100V100H50Z" fill="#b56a48"/><path d="M0 0H100M0 50H100M0 0V100M50 0V100" stroke="#8a4736" stroke-width="3"/></pattern>
<radialGradient id="gc-glow" cx=".5" cy=".4" r=".75"><stop offset="0" stop-color="#ffcf7a" stop-opacity=".6"/><stop offset="1" stop-color="#ffcf7a" stop-opacity="0"/></radialGradient></defs>
<rect width="800" height="600" fill="url(#gc-tiles)"/><rect width="800" height="600" fill="url(#gc-glow)"/>
<path d="M0 494H800V600H0Z" fill="#5a2f4c"/><path d="M0 494H800V506H0Z" fill="#7b4362"/>${garland(520, 4, 5)}
<g>${(() => { const r = rand(77); return Array.from({ length: 46 }, () => `<rect x="${r1(r() * 790)}" y="${r1(r() * 480)}" width="9" height="5" rx="1.500" fill="${LIGHTS[Math.floor(r() * LIGHTS.length)]}" opacity=".75" transform="rotate(${Math.round(r() * 180)} 400 240)"/>`).join(''); })()}</g></svg>`;

/** A stretch of the castle wall that repeats: 120 long, 48 thick. The battlements look outside. `up`: the wall runs from left to right. */
const bricks = `<rect y="8" width="120" height="40" fill="#8b84b5"/><path d="M0 8V0H24V8H48V0H84V8H108V0H120V8Z" fill="#a7a0cf"/><path d="M0 8H120V14H0Z" fill="#a7a0cf"/><path d="M0 28H120M30 14V28M90 14V28M0 28V48M60 28V48" stroke="#5f588d" stroke-width="3.500" fill="none"/><path d="M0 42H120V48H0Z" fill="#5f588d"/><path d="M0 8V1.500H24V8H48V1.500H84V8H108V1.500H120M0 46.500H120" stroke="${INK}" stroke-width="3.500" fill="none" stroke-linejoin="round"/>`;
const asUrl = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
export const WALL = {
  across: asUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="48" viewBox="0 0 120 48">${bricks}</svg>`),
  down: asUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="120" viewBox="0 0 48 120"><g transform="translate(48 0) rotate(90)">${bricks}</g></svg>`),
};
