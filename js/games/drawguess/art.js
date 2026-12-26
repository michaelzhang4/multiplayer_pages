// All artwork of the attic studio, drawn in code. Trusted static markup: only numbers computed here get into it.

const r1 = (n) => Math.round(n * 10) / 10;
const svg = (box, body, cls = '') => `<svg class="${cls}" viewBox="0 0 ${box} ${box}" aria-hidden="true" focusable="false">${body}</svg>`;
const line = (body, w = 2) => `<g fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;

export const PAPER = '#fbf4e4';

// ---------------------------------------------------------------- small icons

export const ICONS = {
  bucket: svg(28, `<path d="M4.200 13.600 14.300 3.500l9.900 9.900-8.700 8.700a2.800 2.800 0 0 1-4 0l-7.300-7.300a.85.85 0 0 1 0-1.200z" fill="#d9d3c6"/><path class="dg-paint" d="M5.600 14.200h17.900l-8 7.900a2.800 2.800 0 0 1-4 0z"/><path d="M11 6.800 8.200 4" fill="none" stroke="#d9d3c6" stroke-width="2.400" stroke-linecap="round"/><path class="dg-paint" d="M25 16.500c1.700 2.500 2.300 3.900 2.300 5a2.300 2.300 0 0 1-4.600 0c0-1.100.6-2.500 2.300-5z"/>`),
  eraser: svg(28, '<g transform="rotate(-38 14 14)"><rect x="3.500" y="8.500" width="21" height="11" rx="2.600" fill="#f39aa8"/><path d="M13 8.500h8.900a2.600 2.600 0 0 1 2.600 2.600v5.800a2.600 2.600 0 0 1-2.600 2.600H13z" fill="#5c8fd6"/><path d="M13 8.500v11" stroke="#fbf4e4" stroke-width="1.600"/></g><path d="M5 25.500h9" stroke="#d9d3c6" stroke-width="2" stroke-linecap="round"/>'),
  undo: svg(28, line('<path d="M10 6 4.500 11.500 10 17"/><path d="M5 11.500h11.500a6 6 0 0 1 0 12H12"/>', 2.8)),
  clear: svg(28, '<path d="M6 3.500h11.500L23 9v15.500H6z" fill="#fbf4e4"/><path d="M17.500 3.500V9H23z" fill="#c9bfa9"/><path d="m11 13 7 7m0-7-7 7" stroke="#e0392f" stroke-width="2.600" stroke-linecap="round"/>'),
  cards: svg(28, '<g stroke="#171a26" stroke-width="1.400"><rect x="3.500" y="7" width="11" height="16" rx="2" fill="#b9ad97" transform="rotate(-14 9 15)"/><rect x="8.500" y="5.500" width="11" height="16" rx="2" fill="#e2d8c4"/><rect x="14" y="7" width="11" height="16" rx="2" fill="#fbf4e4" transform="rotate(14 19.500 15)"/></g><path d="m19.300 11.500 1.100 2.500 2.700.3-2 1.900.6 2.700-2.400-1.400-2.400 1.400.6-2.700-2-1.900 2.700-.3z" fill="#f5872a" transform="rotate(14 19.500 15)"/>'),
  giveup: svg(28, '<path d="M6.500 4v21" stroke="#c68a5b" stroke-width="2.800" stroke-linecap="round"/><path d="M8 5c4-2 7 1.800 11 .4 1.800-.6 3-.9 4-.9v10.700c-4 0-5 2-8.500 1.200C12 15.800 10.500 15 8 16z" fill="#fbf4e4"/>'),
  send: svg(24, line('<path d="M5 12h13M12.500 5.500 19 12l-6.500 6.500"/>', 2.8)),
  tick: svg(24, line('<path d="m5 12.800 4.600 4.700L19 7.500"/>', 3.4)),
  flame: svg(24, '<path d="M12.600 1.800c.7 4.300 5.900 6.600 5.900 12.600a6.700 6.700 0 0 1-13.400.2c0-3.300 1.900-5 3-7.400.8 1.100 1.200 1.900 1.300 3 1.900-2.100 3-4.800 3.200-8.400z" fill="#ff7a2e"/><path d="M12 12.200c.4 1.900 2.900 2.900 2.900 5.500a3 3 0 0 1-6 0c0-1.700 1.100-2.500 1.700-3.700.5.5.7.9.8 1.400.4-.9.6-1.900.6-3.200z" fill="#ffd45c"/>'),
  bulb: svg(24, '<path class="dg-glass" d="M12 2.500a7 7 0 0 0-4 12.700c.8.700 1.100 1.200 1.200 2.300h5.600c.1-1.100.4-1.600 1.200-2.300a7 7 0 0 0-4-12.700z"/><path d="M9.500 19.500h5M10.500 22h3" stroke="#a9aec0" stroke-width="1.900" stroke-linecap="round"/>'),
  save: svg(24, line('<path d="M12 4v11M7.500 10.800 12 15.300l4.500-4.500M4.500 19.500h15"/>', 2.6)),
  close: svg(24, line('<path d="m6 6 12 12M18 6 6 18"/>', 2.8)),
  clock: svg(24, line('<circle cx="12" cy="13" r="8"/><path d="M12 8.500V13l3 2M9.500 2.500h5"/>', 2.2)),
};

/** What is on a card: easy, harder, silly. */
export const KIND_ICONS = {
  easy: svg(32, '<path d="M27.500 4C15 4 7.500 10.500 6.500 21.500c9.500 1.500 19-3.500 21-17.500z" fill="#41b3a3"/><path d="M4 28c2.500-7 8-13 15.500-17.500M8.500 20.500l8-1M12.500 15.500l8-1.500" fill="none" stroke="#fbf4e4" stroke-width="1.900" stroke-linecap="round"/><path d="M4 28.500 7 21" stroke="#2c7f74" stroke-width="2.200" stroke-linecap="round"/>'),
  hard: svg(32, '<path d="M1.500 27.500 12.500 8l6.200 10.400L22 13.500l8.500 14z" fill="#6a63b5"/><path d="M12.500 8 8.200 15.600l2.600 1.500 1.900-2 2.200 2.300 2.100-1.700z" fill="#fbf4e4"/><path d="m22 13.500-2.400 3.500 2.200 1 1.500-1.300 1.700 1.300z" fill="#fbf4e4"/><path d="M12.500 8V2.500l5.500 2-5.500 2" fill="#ff7a66"/>'),
  silly: svg(32, '<path d="m17 5.500 9 21.500c-4.500 2.500-14.500 2.500-19 0z" fill="#ff8f3d"/><path d="m13.600 13.400 7.600 2.500M10.600 20.500l12.500 3.700" stroke="#ffd45c" stroke-width="2.600"/><circle cx="17" cy="5" r="3.200" fill="#ff8cb4"/><path d="M4 6.500l2.500 2.500M28 8l-2.500 2M3.500 14.500l2.500-.5" stroke="#74c4f2" stroke-width="2.200" stroke-linecap="round"/>'),
};

// ---------------------------------------------------------------- twists

const C = '#fbf4e4', A = '#ffc65c', K = '#26222e';
const TWIST_ART = {
  line: `<path d="M6 36C10 8 22 6 21 20S9 32 14 22 34 6 36 20s-12 16-8 6 10-6 14 2" fill="none" stroke="${A}" stroke-width="4.400" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6" cy="36" r="4" fill="${C}"/>`,
  blind: `<path d="M5 20c10 13 28 13 38 0" fill="none" stroke="${C}" stroke-width="4.600" stroke-linecap="round"/><path d="M9.500 27 5 33.500M18.500 31.500 16 39M29.500 31.500 32 39M38.500 27l4.500 6.500" fill="none" stroke="${A}" stroke-width="4" stroke-linecap="round"/>`,
  mirror: `<path d="M20 11v26C8 40 3 33 8 25 2 18 8 8 20 11z" fill="${A}"/><path d="M28 11v26c12 3 17-4 12-12 6-7 0-17-12-14z" fill="none" stroke="${A}" stroke-width="3.400" stroke-linejoin="round"/><path d="M24 4v40" stroke="${C}" stroke-width="3" stroke-dasharray="4 5" stroke-linecap="round"/>`,
  big: `<path d="M44 4 27 17l5 5z" fill="#c68a5b" stroke="#c68a5b" stroke-width="4" stroke-linejoin="round"/><path d="m24 15 10 10-5 5-11-10z" fill="#d9d3c6"/><path d="M19 20 30 31c-3 11-15 13-26 11 5-4 2-19 15-22z" fill="${A}"/>`,
  straight: `<g transform="rotate(-32 24 24)"><rect x="1" y="16" width="46" height="16" rx="3" fill="${A}"/><path d="M8 17v7M15 17v5M22 17v7M29 17v5M36 17v7M42 17v5" stroke="${K}" stroke-width="2.400" stroke-linecap="round"/></g>`,
  ink: `<path d="M17 5h14v8l3 3c4 3 6 6 6 11v11a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5V27c0-5 2-8 6-11l3-3z" fill="#3a4361"/><path class="dg-level" d="M11 20h26c.700 2 1 4 1 7v10.500a3.500 3.500 0 0 1-3.500 3.500h-21a3.500 3.500 0 0 1-3.500-3.500V27c0-3 .3-5 1-7z" fill="${A}"/><rect x="14.500" y="3" width="19" height="7" rx="2.500" fill="#c68a5b"/><path d="M14 24c-1 2-1.500 4-1.500 7" stroke="${C}" stroke-width="2.400" stroke-linecap="round" opacity=".7"/>`,
  flip: `<g transform="rotate(180 24 25)"><circle cx="24" cy="25" r="17" fill="${A}"/><circle cx="17.500" cy="20.500" r="2.800" fill="${K}"/><circle cx="30.500" cy="20.500" r="2.800" fill="${K}"/><path d="M15.500 29c4 7 13 7 17 0" fill="none" stroke="${K}" stroke-width="3.200" stroke-linecap="round"/></g><path d="M5 13C8 7 13 3.500 19 3l-3-1.500M43 37c-3 6-8 9.500-14 10l3 1" fill="none" stroke="${C}" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round"/>`,
  dots: [[8, 34, 5, A], [15, 21, 4.200, C], [24, 12, 5, A], [34, 15, 4.200, C], [40, 26, 5, A], [34, 37, 4.200, C], [23, 33, 5, A]].map(([x, y, r, c]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join(''),
  wobble: `<path d="M4 30c3-9 6-9 9 0s6 9 9 0 6-9 9 0 5 8 7 2" fill="none" stroke="${A}" stroke-width="4.400" stroke-linecap="round"/><path d="m36 26 6-20 4 1.300-6 20-4.600 4.700z" fill="${C}"/><path d="M29 12c-2-2-2-4 0-6M23 14c-3-3-3-7 0-10" fill="none" stroke="${C}" stroke-width="2.600" stroke-linecap="round"/>`,
  rainbow: `<g fill="none" stroke-width="5"><path d="M4 37a20 20 0 0 1 40 0" stroke="#e0392f"/><path d="M9 37a15 15 0 0 1 30 0" stroke="${A}"/><path d="M14 37a10 10 0 0 1 20 0" stroke="#41b3a3"/><path d="M19 37a5 5 0 0 1 10 0" stroke="#74c4f2"/></g><path d="M2 40c0-4 5-5 7-2 4-1 6 2 5 5H4c-1.500 0-2-1.500-2-3zM34 43c-1-3 1-6 5-5 2-3 7-2 7 2 0 1.500-.5 3-2 3z" fill="${C}"/>`,
};
export const TWIST_NAMES = {
  line: 'One line', blind: 'Blindfold', mirror: 'Mirror', big: 'Big brush', straight: 'Straight lines',
  ink: 'Little ink', flip: 'Upside down', dots: 'Dots', wobble: 'Wobbly pen', rainbow: 'Rainbow',
};
export const twistSVG = (id) => (Object.hasOwn(TWIST_ART, id) ? svg(48, TWIST_ART[id], 'dg-twist-art') : '');

/** Lies over the paper of an artist who may not look. */
export const BLINDFOLD = `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <rect width="400" height="300" fill="#2b2f4a"/><g fill="#343957">${Array.from({ length: 35 }, (_, i) => `<circle cx="${r1((i % 7) * 66 + (Math.floor(i / 7) % 2) * 33)}" cy="${Math.floor(i / 7) * 70 + 10}" r="9"/>`).join('')}</g>
  <path d="M-10 118c80-26 130-30 210-30s130 4 210 30v64c-80 26-122 34-146 34-32 0-40-34-64-34s-32 34-64 34c-24 0-66-8-146-34z" fill="#171a2b"/>
  <path d="M-10 126c80-26 130-30 210-30s130 4 210 30" fill="none" stroke="#4a5178" stroke-width="2.500" stroke-dasharray="7 7"/>
  <g fill="none" stroke="#ffc65c" stroke-width="7" stroke-linecap="round"><path d="M86 142c18 20 48 20 66 0M248 142c18 20 48 20 66 0"/><path d="m90 156-9 11M110 164l-4 14M129 164l4 14M148 156l9 11M252 156l-9 11M272 164l-4 14M291 164l4 14M310 156l9 11" stroke-width="5"/></g></svg>`;

/** The partner's pen, tip at the top left corner of its box. */
export const PEN = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M2 2 13 6.500 33.500 27a5 5 0 0 1 0 7l-.5.500a5 5 0 0 1-7 0L5.500 14z" fill="var(--by)" stroke="#171a26" stroke-width="2.200" stroke-linejoin="round"/><path d="M2 2 13 6.500 5.500 14z" fill="#fbf4e4" stroke="#171a26" stroke-width="2.200" stroke-linejoin="round"/></svg>';

const SPLATS = [
  'M50 14c9-1 9 9 17 10s17-7 21 1-10 12-9 20 15 11 11 19-15 1-21 7-1 20-11 21-8-14-16-17-18 8-23 0 8-15 5-22-17-8-15-17 14-4 20-10 2-20 21-12z',
  'M44 20c6-9 14-3 13 6s8 8 16 3 16 2 11 10-13 7-11 15 15 9 11 17-13 3-19-2-9 0-10 9-12 9-13 0 0-13-8-13-17 8-21 0 5-12 12-15 4-11-2-17-1-15 8-13 9 7 13 0z',
];
export const splat = (i, fill) => `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${SPLATS[i % 2]}" fill="${fill}"/><circle cx="${i % 2 ? 88 : 12}" cy="22" r="5" fill="${fill}"/><circle cx="${i % 2 ? 10 : 93}" cy="80" r="3.500" fill="${fill}"/><circle cx="82" cy="${i % 2 ? 88 : 10}" r="2.800" fill="${fill}"/></svg>`;

// ---------------------------------------------------------------- the attic, drawn to measure

/**
 * A sagging cable with bulbs in amber and everybody's colours, lowest at `cx`.
 * With a sign hanging there (`hole`: half its width) no bulb hangs behind it, and those beside it can burn brighter.
 */
export function lights(w, y, sag, gap, cx = w / 2, hole = 0, seats = 2) {
  const span = w / Math.max(1, Math.round(w / 420)), from = cx - span / 2 - Math.ceil((cx - span / 2) / span - 0.001) * span, each = Math.round(span / gap);
  const colour = Array.from({ length: seats }, (_, i) => ['#ffc65c', `var(--p${i})`]).flat();
  let cable = `M${r1(from)} ${r1(y)}`, bulbs = '', bright = '', n = 0;
  for (let left = from; left < w; left += span) {
    cable += `Q${r1(left + span / 2)} ${r1(y + sag * 2)} ${r1(left + span)} ${r1(y)}`;
    for (let i = 0; i < each; i++) {
      const t = (i + 0.5) / each, x = r1(left + t * span), by = y + 4 * sag * t * (1 - t), c = colour[n++ % colour.length], away = Math.abs(x - cx);
      if (away < hole || x < -12 || x > w + 12) continue;
      bulbs += `<circle cx="${x}" cy="${r1(by + 8)}" r="11" fill="${c}" opacity=".16"/><path d="M${x} ${r1(by)}v3" stroke="#0c0e16" stroke-width="4"/><circle cx="${x}" cy="${r1(by + 7.500)}" r="4.600" fill="${c}"/>`;
      if (hole && away < hole + gap * 2.2) bright += `<circle cx="${x}" cy="${r1(by + 8)}" r="28" fill="${c}" opacity=".2"/><circle cx="${x}" cy="${r1(by + 8)}" r="16" fill="${c}" opacity=".5"/><circle cx="${x}" cy="${r1(by + 7.500)}" r="6" fill="#fff6dc"/>`;
    }
  }
  return `<path d="${cable}" fill="none" stroke="#0c0e16" stroke-width="2.200"/>${bulbs}${bright && `<g class="dg-bright">${bright}</g>`}`;
}

export function planks(w, h, step) {
  let out = '';
  for (let x = 0, i = 0; x < w; x += step, i++) {
    out += `<rect x="${r1(x)}" width="${r1(step - 1.500)}" height="${h}" fill="${['#2b2544', '#262040', '#2f294a', '#241f3a'][(i * 7) % 4]}"/>`;
    out += `<path d="M${r1(x + step * 0.3)} ${r1(h * (0.12 + 0.23 * (i % 3)))}v${r1(h * 0.21)}M${r1(x + step * 0.72)} ${r1(h * (0.5 - 0.17 * (i % 3)))}v${r1(h * 0.16)}" stroke="#1d1832" stroke-width="1.600" stroke-linecap="round"/>`;
  }
  return out;
}

/** The cat of the house. Asleep on the window sill until a word is found. (0, 0) is where it sits, about 74 wide and 66 high. */
const CAT = `<g class="dg-cat"><path d="M27-6c12 2 19 8 17 20-1 8-9 11-9 17" fill="none" stroke="#3a3350" stroke-width="8" stroke-linecap="round"/>
  <path d="M-34 0c-3-26 12-44 34-44S37-26 34 0z" fill="#3a3350"/><path d="M-13-50-17-70l13 9h9l13-9-4 21c6 6 6 17-1 22-7 6-20 6-26 0-7-5-7-16-1-23z" fill="#443c5e"/>
  <path d="M-20 0c0-9 4-13 10-13S0-9 0 0zM2 0c0-9 4-13 10-13S22-9 22 0z" fill="#443c5e"/>
  <g class="dg-cat-asleep" fill="none" stroke="#d9cfe8" stroke-width="2" stroke-linecap="round"><path d="M-9.500-42c2 2.400 5 2.400 7 0M4.500-42c2 2.400 5 2.400 7 0"/></g>
  <g class="dg-cat-awake"><circle cx="-6" cy="-43" r="4.600" fill="#ffc65c"/><circle cx="8" cy="-43" r="4.600" fill="#ffc65c"/><path d="M-6-46v6M8-46v6" stroke="#1d1832" stroke-width="2.400" stroke-linecap="round"/></g>
  <path d="M-1-37h4l-2 2.400z" fill="#ff8cb4"/></g>`;

/** A window with a view over the roofs. (cx, sill): the middle of the sill. s: width of the glass. */
function moonWindow(cx, sill, s) {
  const k = s / 200, stars = [[-68, -196, 2], [-30, -232, 1.500], [-78, -120, 1.500], [22, -206, 1.500], [74, -92, 1.800], [-20, -150, 1.300], [-52, -84, 1.300], [4, -98, 1.600]];
  const shape = 'M-100 0V-170A100 100 0 0 1 100-170V0z';
  return `<g transform="translate(${r1(cx)} ${r1(sill)}) scale(${k.toFixed(3)})">
    <path d="M-100 0V-170A100 100 0 0 1 100-170V0z" fill="#1a1633" stroke="#6b4a38" stroke-width="22" stroke-linejoin="round"/>
    <clipPath id="dg-pane"><path d="${shape}"/></clipPath>
    <g clip-path="url(#dg-pane)"><rect x="-100" y="-270" width="200" height="270" fill="#27377a"/><rect x="-100" y="-120" width="200" height="120" fill="#33489a"/><rect x="-100" y="-62" width="200" height="62" fill="#4560b8"/>
      <circle cx="42" cy="-168" r="52" fill="#ffe9b8" opacity=".14"/><circle cx="42" cy="-168" r="31" fill="#ffe9b8"/><circle cx="31" cy="-176" r="6" fill="#f3d592"/><circle cx="51" cy="-158" r="8.500" fill="#f3d592"/><circle cx="53" cy="-181" r="3.500" fill="#f3d592"/>
      <g fill="#fbf4e4">${stars.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r * 1.400}"/>`).join('')}</g>
      <path d="M-100 0v-46l34-26 30 24v-26h16v16l18 14 42-34 44 36v42z" fill="#1c1838"/><g fill="#ffc65c"><rect x="-72" y="-40" width="11" height="13"/><rect x="34" y="-34" width="11" height="13"/><rect x="54" y="-34" width="11" height="13"/></g></g>
    <path d="M0-270V0M-100-128h200" stroke="#6b4a38" stroke-width="9"/><path d="${shape}" fill="none" stroke="#8a614a" stroke-width="3"/>
    <rect x="-128" y="-4" width="256" height="19" rx="4" fill="#8a614a"/><rect x="-128" y="9" width="256" height="7" rx="3" fill="#54382a"/>
    <g transform="translate(-86 -4)"><path d="M-19-31h38l-5 31h-28z" fill="#d2603f"/><path d="M-22-37h44v9h-44z" fill="#e57850"/><path d="M0-37c-3-24-24-22-28-40 20-2 27 14 28 26 0-20 8-34 27-36 1 22-16 26-24 50z" fill="#3f9d6c"/></g>
    <g transform="translate(46 -3) scale(1.120)">${CAT}</g></g>`;
}

/** People who came to see the exhibition, from behind. (0, 0) is the floor. */
export const VISITOR = {
  bun: '<path d="M-52 0c0-50 14-72 38-78v-14h28v14c24 6 38 28 38 78z"/><circle cy="-116" r="30"/><circle cx="4" cy="-152" r="14"/>',
  cap: '<path d="M-38 0c0-36 10-52 27-57v-9h22v9c17 5 27 21 27 57z"/><circle cy="-84" r="24"/><path d="M-26-86c0-20 12-30 26-30s26 10 26 30zM20-94h22c2 5 0 8-4 8H20z"/>',
  beret: '<path d="M-56 0c0-54 15-78 41-85v-14h30v14c26 7 41 31 41 85z"/><circle cy="-123" r="31"/><path d="M-42-138c4-18 24-28 44-26s34 12 32 26c-18 9-56 10-76 0zM0-164l4-10"/>',
};
const cat = '<path d="M-26 0c-4-30 6-48 16-54-6-8-6-18-3-24l-3-16 11 7h10l11-7-3 16c3 6 3 16-3 24 10 6 20 24 16 54z"/><path d="M24-4c16 2 22-10 16-22" fill="none" stroke="#171227" stroke-width="9" stroke-linecap="round"/>';

/** @param {{ w: number, h: number, seats?: number, wide: boolean, paper: { x: number, y: number, w: number, h: number }, cable: { x: number, y: number, sag: number, hole: number }, shelf: number, talk?: { x: number, w: number, h: number } | null }} g */
export function atticSVG({ w, h, seats = 2, wide, paper: p, cable, shelf, talk = null }) {
  const cx = p.x + p.w / 2, floor = wide ? Math.min(h - 26, shelf + 30) : h + 10, bottom = p.y + p.h;
  const beam = (flip) => {
    const x = (v) => r1(flip ? w - v : v), a = Math.min(w * 0.17, 270), b = Math.min(h * 0.34, 300);
    return `<path d="M${x(0)} 0H${x(a)}L${x(0)} ${r1(b)}z" fill="#120e20"/><path d="M${x(a)} 0h${flip ? -34 : 34}L${x(0)} ${r1(b + 44)}V${r1(b)}z" fill="#4a3329"/><path d="M${x(a + 34)} 0L${x(0)} ${r1(b + 44)}" stroke="#6b4a38" stroke-width="3"/>`;
  };
  const leg = (side) => {
    const top = cx + side * p.w * 0.27, foot = cx + side * p.w * 0.36, t = 11;
    return `<path d="M${r1(top - t)} ${r1(bottom)}h${2 * t}L${r1(foot + t)} ${h + 4}h${-2 * t}z" fill="#8a5a3a"/><path d="M${r1(top + t - 5)} ${r1(bottom)}h5L${r1(foot + t)} ${h + 4}h-5z" fill="#6d4329"/>`;
  };
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
    <defs>
      <radialGradient id="dg-glow" gradientUnits="userSpaceOnUse" cx="${r1(cx)}" cy="${r1(p.y + p.h * 0.42)}" r="${r1(Math.max(p.w, p.h) * 0.86)}"><stop offset="0" stop-color="#ffb84d" stop-opacity=".62"/><stop offset=".55" stop-color="#ff9d3c" stop-opacity=".24"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>
      <linearGradient id="dg-dusk" x2="0" y2="1"><stop offset="0" stop-color="#100c1c" stop-opacity=".45"/><stop offset=".3" stop-color="#100c1c" stop-opacity="0"/><stop offset="1" stop-color="#100c1c" stop-opacity=".5"/></linearGradient>
    </defs>
    ${planks(w, h, wide ? 86 : 62)}
    ${wide ? beam(false) + beam(true) : ''}
    <rect width="${w}" height="${h}" fill="url(#dg-dusk)"/>
    ${wide && talk && talk.w > 170 && h > 560 ? moonWindow(talk.x + talk.w / 2 + 6, floor - Math.min(96, h * 0.1), Math.min(178, talk.w * 0.66, h * 0.24)) : ''}
    <rect width="${w}" height="${h}" fill="url(#dg-glow)"/>
    ${cable.y > 4 ? lights(w, 0, 9, 44, w / 2, 0, seats) : ''}${lights(w, cable.y, cable.sag, wide ? 58 : 44, cable.x, cable.hole, seats)}
    ${wide ? `<path d="M0 ${floor}h${w}V${h}H0z" fill="#2a1f1d"/><path d="M0 ${floor}h${w}" stroke="#46332c" stroke-width="3"/>
    <g opacity=".9"><g transform="translate(${r1(p.x - 62)} ${floor + 2}) scale(1.100 .3)"><path d="${SPLATS[0]}" fill="var(--p0)"/></g><g transform="translate(${r1(p.x + p.w - 30)} ${floor}) scale(1 .28)"><path d="${SPLATS[1]}" fill="var(--p1)"/></g></g>
    ${leg(-1)}${leg(1)}` : ''}
  </svg>`;
}

/** The gallery at the end: the same wall with all lamps on. `side`: room beside the panel at the bottom, for visitors. */
export function gallerySVG(w, h, side = 0, seats = 2) {
  const k = Math.min(1, h / 900) * Math.min(1, side / 300), at = (x, kind, size = 1) => `<g transform="translate(${r1(x)} ${h + 4}) scale(${(k * size).toFixed(3)})">${kind}</g>`;
  const people = side < 190 ? '' : `<g fill="#171227" stroke="#171227" stroke-width="2">${at(side * 0.3, VISITOR.bun)}${at(side * 0.68, VISITOR.cap, 0.95)}${at(w - side * 0.34, VISITOR.beret)}${at(w - side * 0.76, cat, 0.9)}</g>`;
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
    <defs><radialGradient id="dg-warm" cx=".5" cy=".36" r=".75"><stop offset="0" stop-color="#ffb84d" stop-opacity=".4"/><stop offset=".6" stop-color="#ff9d3c" stop-opacity=".16"/><stop offset="1" stop-color="#100c1c" stop-opacity=".3"/></radialGradient></defs>
    ${planks(w, h, w > 860 ? 86 : 62)}<rect width="${w}" height="${h}" fill="url(#dg-warm)"/>${lights(w, 2, w > 860 ? 17 : 9, w > 860 ? 58 : 44, w / 2, 0, seats)}${people}</svg>`;
}
