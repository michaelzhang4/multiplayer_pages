// Everything drawn in Eight Beats that is not a monster: signs, relics, the organ. The monsters are Monster Match's, read only.
// All of this is our own fixed markup. What comes from the partner only ever chooses between these drawings, after vet.js.
import { formsOf, isLoaded, loadMonster } from '../monsters/art.js';

export const INK = '#2b1710', BRASS = '#e9b653', PAPER = '#f7ebcf';

// ---------------------------------------------------------------- signs (viewBox 0 0 24 24, currentColor)

const sign = (inner) => `<svg class="eb-sign" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const solid = (d) => sign(`<path d="${d}" fill="currentColor" stroke="none"/>`);
const HEART = 'M12 21C5 16 2 12.500 2 8.500C2 5.300 4.500 3 7.300 3C9.300 3 11 4.100 12 6C13 4.100 14.700 3 16.700 3C19.500 3 22 5.300 22 8.500C22 12.500 19 16 12 21Z';
export const SIGNS = {
  sword: sign('<path d="M21.500 2.500V7L11.500 17L7 12.500L17 2.500Z" fill="currentColor" stroke="none"/><path d="M4.500 11.500L12.500 19.500M7.500 16.500L3 21"/>'),
  wall: solid('M2 4H9.500V8.700H2ZM11.200 4H22V8.700H11.200ZM2 10.200H5.500V14.900H2ZM7.200 10.200H15.500V14.900H7.200ZM17.200 10.200H22V14.900H17.200ZM2 16.400H11.500V21H2ZM13.200 16.400H22V21H13.200Z'),
  shield: solid('M12 2L21 5.200V11C21 16.700 17.300 20.400 12 22.500C6.700 20.400 3 16.700 3 11V5.200Z'),
  push: sign('<path d="M4.500 5L11.500 12L4.500 19M12.500 5L19.500 12L12.500 19" stroke-width="3.200"/>'),
  heart: solid(HEART),
  crack: sign(`<path d="${HEART}" fill="currentColor" stroke="none"/><path d="M13.500 2.500L9.500 9L14 12L10.500 21.500" stroke="var(--eb-under, #fff)" stroke-width="2.200" fill="none"/>`),
  target: sign('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.200" fill="currentColor" stroke="none"/>'),
  flame: solid('M12.800 1.500C14 6 19.500 8.700 19.500 14.800C19.500 19.200 16.200 22.500 12 22.500C7.800 22.500 4.500 19.400 4.500 15.200C4.500 11.500 7.200 9.800 7.500 6.200C9.500 7.400 10.200 9 10.200 10.700C12 8.600 13.500 5.500 12.800 1.500Z'),
  moon: solid('M20.500 14.500C19 19 15.200 21.500 11.300 21.500C6 21.500 2 17.300 2 12.200C2 7.300 5.300 3.600 9.800 2.500C8.300 8.700 13 15.800 20.500 14.500Z'),
  tick: sign('<path d="M4 12.500L9.500 18.500L20.500 5.500" stroke-width="3.600"/>'),
  cross: sign('<path d="M5 5L19 19M19 5L5 19" stroke-width="3.600"/>'),
  tent: sign('<path d="M12 4L22 20.500H2ZM12 4L10 2M12 4L14 2" fill="none"/><path d="M12 11L16 20.500H8Z" fill="currentColor" stroke="none"/>'),
  crown: solid('M3 6L7.500 11L12 3.500L16.500 11L21 6L19.500 17.500H4.500ZM4.500 19H19.500V21.500H4.500Z'),
  fast: solid('M2 4L12 12L2 20ZM12 4L22 12L12 20Z'),
  skip: solid('M3 4L15.500 12L3 20ZM17 4H21V20H17Z'),
  next: sign('<path d="M3 12H20M13.500 5L20.500 12L13.500 19" stroke-width="3.200"/>'),
  bag: sign('<path d="M5 9H19L20.500 21H3.500ZM8.500 9C8.500 3 15.500 3 15.500 9"/>'),
};

// ---------------------------------------------------------------- relics (viewBox 0 0 48 48)

const relic = (inner) => `<svg class="eb-relicart" viewBox="0 0 48 48" aria-hidden="true" stroke="${INK}" stroke-width="2.800" stroke-linejoin="round" stroke-linecap="round">${inner}</svg>`;
export const RELIC_ART = {
  fork: relic('<path d="M14 4V19C14 25 18 28 21.500 28.500V44H26.500V28.500C30 28 34 25 34 19V4H28.500V18.500C28.500 21.500 26.500 23 24 23C21.500 23 19.500 21.500 19.500 18.500V4Z" fill="#cfd8ea"/><path d="M16.800 7V18" stroke="#fff" stroke-width="2"/><path d="M5 8C3 12 3 16 5 20M43 8C45 12 45 16 43 20" fill="none" stroke="#ffd670"/>'),
  encore: relic('<path d="M24 25C24 32 23 38 20 45" fill="none" stroke="#2f8f57" stroke-width="4"/><path d="M22.500 36C16 37 12 34 10 29C16 28 21 30 22.500 36Z" fill="#46b872"/><path d="M12 15C12 7 18 3 24 3C30 3 36 7 36 15C36 23 31 28 24 28C17 28 12 23 12 15Z" fill="#f0524f"/><path d="M18 14C18 9 22 7.500 25 8.500C29 10 29 15 25.500 16C23 16.700 21 14.500 23 12.500M14 19C18 24 29 24.500 33 17" fill="none" stroke-width="2.300"/>'),
  drum: relic('<path d="M6 17V34C6 39 14 43 24 43C34 43 42 39 42 34V17Z" fill="#e4483f"/><path d="M6 19L14 39M14 23L22 42M24 24L32 41.500M34 23L41 36" stroke="#ffe2a0" stroke-width="2.200" fill="none"/><ellipse cx="24" cy="17" rx="18" ry="7.500" fill="#fdf3dc"/><path d="M9 3L23 15M41 4L28 16" stroke-width="4.400"/><path d="M9 3L23 15M41 4L28 16" stroke="#d9a05b" stroke-width="2"/>'),
  metronome: relic('<path d="M16 5H32L40 43H8Z" fill="#b4703c"/><path d="M19 11H29L33 32H15Z" fill="#fbe9c4"/><path d="M24 31L35 8" stroke-width="3.400"/><path d="M27.500 15.500L34 18.500L32 23L25.500 20Z" fill="#ffc64f"/><path d="M10 36H38" fill="none"/>'),
  hourglass: relic('<path d="M10 5H38M10 43H38" stroke-width="6.500"/><path d="M10 5H38M10 43H38" stroke="#d99a4a" stroke-width="2.400"/><path d="M13.500 8H34.500C34.500 17 28 20 26 24C28 28 34.500 31 34.500 40H13.500C13.500 31 20 28 22 24C20 20 13.500 17 13.500 8Z" fill="#d8f0f5"/><path d="M17.500 14H30.500C29 18 25.500 20 24 23C22.500 20 19 18 17.500 14ZM17 38C18 33 22 32 24 30C26 32 30 33 31 38Z" fill="#ffc64f" stroke="none"/>'),
  icicle: relic('<path d="M5 6H43V13C41 13 40.500 22 38 22C35.500 22 35.500 16 33 16C30 16 29 44 24.500 44C20 44 20 18 17 18C14.500 18 14 28 11.500 28C8.500 28 8 13 5 13Z" fill="#a9e4ff"/><path d="M9 10H27M24 18C24 26 24.500 32 24.800 36" stroke="#fff" stroke-width="2.200" fill="none"/>'),
  mirror: relic('<path d="M20.500 29H27.500V43C27.500 46 20.500 46 20.500 43Z" fill="#d99a4a"/><circle cx="24" cy="17" r="14" fill="#e9b653"/><circle cx="24" cy="17" r="9.500" fill="#d4f1f7"/><path d="M18.500 19L25 11.500M23 22L29 15" stroke="#fff" stroke-width="2.600"/>'),
  whistle: relic('<path d="M4 14H25V20C36 17 45 22 45 31C45 38 39.500 43 32.500 43C25 43 20 37 20 30V25H4Z" fill="#6cc7d9"/><circle cx="32.500" cy="31" r="5.500" fill="#2b1710"/><path d="M8 17.500H20" stroke="#fff" stroke-width="2.200"/><path d="M12 3V8M19 2V8M5 5L7 9" stroke="#ffd670" fill="none"/>'),
};

// ---------------------------------------------------------------- monsters

/** The square around the face in each drawing, for small places: [x, y, size] of the first form, then of the evolved one. */
export const FACES = {
  cinderpaw: [[56, 40, 142], [74, 22, 146]], finlet: [[76, 52, 150], [62, 40, 164]], sporling: [[30, 58, 150], [22, 14, 176]], coilbit: [[82, 62, 146], [106, 58, 134]],
  nebkit: [[62, 46, 146], [104, 50, 136]], fusling: [[84, 46, 132], [74, 4, 156]], embercrow: [[56, 40, 158], [94, 62, 146]], inkpip: [[66, 58, 134], [66, 36, 156]],
  twigator: [[84, 56, 136], [76, 26, 164]], voltray: [[74, 80, 138], [76, 44, 154]], tockling: [[54, 38, 156], [70, 4, 152]], snipkin: [[86, 74, 146], [84, 24, 150]],
  snaplet: [[52, 38, 150], [78, 2, 150]], beatkin: [[68, 46, 142], [78, 4, 150]], prismite: [[62, 34, 148], [108, 20, 132]], voidling: [[66, 60, 148], [64, 8, 166]],
  narlet: [[78, 58, 156], [52, 40, 164]], kilnling: [[74, 40, 148], [84, 6, 154]],
};
let copies = 0;
/**
 * A drawing of a monster that fills in as soon as its file is there.
 * @param {string} id   of the roster
 * @param {boolean} face   only the head, for small places
 */
export function monster(id, evolved, { face = false, cls = '' } = {}) {
  const node = document.createElement('span');
  node.className = `eb-mon ${cls}`;
  node.setAttribute('aria-hidden', 'true');
  const draw = () => {
    node.innerHTML = formsOf(id)[evolved ? 'evolved' : 'base'](`eb${++copies}`);
    if (face) node.firstElementChild?.setAttribute('viewBox', (([x, y, s]) => `${x} ${y} ${s} ${s}`)(FACES[id][evolved ? 1 : 0]));
  };
  if (isLoaded(id)) draw(); else loadMonster(id).then(draw);
  return node;
}

// ---------------------------------------------------------------- the place: a fairground organ at night

const rand = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const round = (v) => Math.round(v * 10) / 10;
/** Pipes from both sides, high at the outside, with their mouths. */
function pipes() {
  const out = [];
  for (let i = 0; i < 9; i++) for (const side of [0, 1]) {
    const w = 34 - i, x = side ? 640 - 24 - i * 34 - w : 24 + i * 34, top = 36 + i * 21 + (i % 2) * 14, mouth = 330 - (8 - i) * 5;
    out.push(`<path d="M${x} 440V${top + w / 2}A${w / 2} ${w / 2} 0 0 1 ${x + w} ${top + w / 2}V440Z" fill="url(#eb-pipe)" stroke="#3b1d10" stroke-width="3"/><path d="M${round(x + w * 0.24)} ${mouth}Q${round(x + w / 2)} ${mouth - 22} ${round(x + w * 0.76)} ${mouth}Z" fill="#2b1710"/><path d="M${round(x + w * 0.24)} ${mouth + 5}H${round(x + w * 0.76)}" stroke="#fff3c4" stroke-width="2.500"/>`);
  }
  return out.join('');
}
/** The front of the organ, where the enemy stands. */
export const STAGE_SVG = `<svg class="eb-front" viewBox="0 0 640 470" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs>
<linearGradient id="eb-pipe"><stop offset="0" stop-color="#8a5a1e"/><stop offset=".3" stop-color="#ffdf8e"/><stop offset=".55" stop-color="#d79b3c"/><stop offset="1" stop-color="#6d4212"/></linearGradient>
<radialGradient id="eb-spot" cx=".5" cy=".46" r=".56"><stop offset="0" stop-color="#fff2c9" stop-opacity=".95"/><stop offset=".5" stop-color="#ffd37a" stop-opacity=".5"/><stop offset="1" stop-color="#ffb84d" stop-opacity="0"/></radialGradient>
<linearGradient id="eb-floor" x2="0" y2="1"><stop offset="0" stop-color="#a8643a"/><stop offset="1" stop-color="#6b3820"/></linearGradient></defs>
<path fill="#5a1626" d="M0 0H640V470H0z"/><g fill="#74203a" opacity=".55">${Array.from({ length: 11 }, (_, i) => `<path d="M${i * 64} 0h30v470h-30z"/>`).join('')}</g>
${pipes()}<path fill="url(#eb-spot)" d="M60 0H580V470H60z"/>
<path d="M0 408Q320 388 640 408V470H0Z" fill="url(#eb-floor)" stroke="#3b1d10" stroke-width="3"/><path d="M0 409Q320 389 640 409V417Q320 397 0 417Z" fill="#e0a066"/>
<ellipse cx="320" cy="430" rx="170" ry="17" fill="#2b1710" opacity=".35"/></svg>`;

/** Lamps along the roof and the striped cloth behind everything. */
const bulbs = (() => { const r = rand(4); return Array.from({ length: 33 }, (_, i) => `<circle cx="${i * 50}" cy="${round(5 + 6 * Math.sin((i % 8) / 8 * Math.PI))}" r="4.500" fill="${['#ffd670', '#ffb0a0', '#a9f0dc'][i % 3]}" opacity="${round(0.7 + r() * 0.3)}"/>`).join(''); })();
export const TENT_SVG = `<svg class="eb-tent" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><defs>
<linearGradient id="eb-night" x2="0" y2="1"><stop offset="0" stop-color="#123b41"/><stop offset=".55" stop-color="#0e2c33"/><stop offset="1" stop-color="#091c22"/></linearGradient>
<radialGradient id="eb-glow" cx=".5" cy="0" r=".9"><stop offset="0" stop-color="#ffcf7a" stop-opacity=".34"/><stop offset="1" stop-color="#ffcf7a" stop-opacity="0"/></radialGradient></defs>
<path fill="url(#eb-night)" d="M0 0H1600V900H0z"/><g fill="#1a525a" opacity=".45">${Array.from({ length: 12 }, (_, i) => { const x = i * 134; return `<path d="M800 -260L${x * 1.45 - 370} 900H${x * 1.45 - 370 + 92}Z"/>`; }).join('')}</g>
<path fill="url(#eb-glow)" d="M0 0H1600V900H0z"/><path d="M0 4Q200 16 400 4Q600 16 800 4Q1000 16 1200 4Q1400 16 1600 4" fill="none" stroke="#071519" stroke-width="2.500"/>${bulbs}</svg>`;
