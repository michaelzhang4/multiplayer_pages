// The arenas as pictures (viewBox 0 0 1600 900), one night each, behind everything else. White names, monsters and cards lie on top, so a
// scene stays dark. What it is known by stands where there is room: along the top, at both sides and on the ground. A phone shows only
// the middle of it, x from 580 to 1020, so there has to be something of it there as well, but nothing bright at x 589-680 and 805-897
// above y 135: that is behind the names and the charge of the other side's monsters. All of this is our own fixed markup.
import { isArena } from './arenas.js';

const rand = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const many = (n, seed, draw) => { const r = rand(seed); return Array.from({ length: n }, (_, i) => draw(r, i)).join(''); };
const mirrored = (inner) => `<g transform="matrix(-1 0 0 1 1600 0)">${inner}</g>`;
const both = (inner) => inner + mirrored(inner);

/** Stars, embers or snow: most of them high up. */
const dots = (n, seed, size, low = 470) => many(n, seed, (r) => { const s = r(); return `<circle cx="${Math.round(r() * 1600)}" cy="${Math.round(r() ** 1.4 * low)}" r="${(size * (0.6 + s)).toFixed(1)}" opacity="${(0.35 + s * 0.6).toFixed(2)}"/>`; });
function firs(y, size, seed) {
  const r = rand(seed);
  let d = `M-20 ${y + 60}`;
  for (let x = -20; x < 1620;) { const w = size * (0.5 + r() * 0.5), h = size * (1.1 + r() * 1.4); d += `L${Math.round(x)} ${y}L${Math.round(x + w / 2)} ${Math.round(y - h)}L${Math.round(x + w)} ${y}`; x += w * 0.92; }
  return `${d}V${y + 60}Z`;
}
/** Lanterns along the wall: the left half burns in my colour, the right half in my partner's. */
const LANTERNS = [90, 250, 410, 570, 1030, 1190, 1350, 1510].map((x, i) => {
  const y = Math.round(556 - 36 * (Math.abs(x - 800) / 800) ** 2 * 1.6);
  return `<g transform="translate(${x} ${y})" class="${i < 4 ? 'is-mine' : 'is-theirs'}"><circle class="mm-halo" r="92" cy="-22" fill="url(#mm-halo-${i < 4 ? 'm' : 't'})"/><path d="M-5 26V-8H5V26Z" fill="#17142f"/><path d="M-11 -34H11L8 -8H-8Z" fill="currentColor"/><path class="mm-core" d="M-4 -30H3L2 -12H-3Z" fill="#fff"/><path d="M-14 -34L0 -44L14 -34Z" fill="#17142f"/></g>`;
}).join('');

const fade = (id, colours, at) => `<linearGradient id="${id}" x2="0" y2="1">${colours.map((c, i) => `<stop offset="${at[i]}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const glow = (id, colour, most) => `<radialGradient id="${id}"><stop offset="0" stop-color="${colour}" stop-opacity="${most}"/><stop offset="1" stop-color="${colour}" stop-opacity="0"/></radialGradient>`;

/**
 * `sky`: 4 colours from the top down, `ground`: 3, `wall`: body and top. `defs`, `back` (behind the wall) and `front` (on the ground): markup.
 * `wake`: what the arena does when somebody has won its race, behind the wall and in front of everything. It is hidden until then.
 */
const draw = ({ sky, ground, wall, edge, field, line, defs = '', back, front, wake: [far, near] }) => `<svg class="mm-arena" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs>${fade('mm-sky', sky, [0, 0.34, 0.6, 0.72])}${fade('mm-ground', ground, [0, 0.45, 1])}
${['m', 't'].map((k) => `<radialGradient id="mm-halo-${k}" class="${k === 'm' ? 'is-mine' : 'is-theirs'}"><stop offset="0" stop-color="currentColor" stop-opacity=".75"/><stop offset=".3" stop-color="currentColor" stop-opacity=".3"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></radialGradient>`).join('')}
<radialGradient id="mm-field" cx=".5" cy=".3" r=".7"><stop offset="0" stop-color="${field}" stop-opacity=".5"/><stop offset="1" stop-color="${field}" stop-opacity="0"/></radialGradient>${defs}</defs>
<path fill="url(#mm-sky)" d="M0 0H1600V900H0z"/>
${back}<g class="mm-wake">${far}</g>
<path d="M0 520C400 584 1200 584 1600 520V660H0Z" fill="${wall[0]}"/><path d="M0 520C400 584 1200 584 1600 520V536C1200 600 400 600 0 536Z" fill="${wall[1]}"/>
${LANTERNS}
<path d="M0 604C400 640 1200 640 1600 604V900H0Z" fill="url(#mm-ground)"/><path d="M0 604C400 640 1200 640 1600 604V612C1200 648 400 648 0 612Z" fill="${edge}" opacity=".4"/>
<ellipse cx="800" cy="770" rx="760" ry="126" fill="url(#mm-field)"/>
${front}
<g fill="none" stroke="${line}" stroke-opacity=".3" stroke-width="5"><ellipse cx="800" cy="768" rx="700" ry="106"/><ellipse cx="800" cy="768" rx="180" ry="30"/><path d="M800 662V738M800 798V874"/></g><g class="mm-wake">${near}</g>
</svg>`;

// ---------------------------------------------------------------- what stands in them

const at = (x, y, inner, more = '') => `<g transform="translate(${x} ${y})${more}">${inner}</g>`;
const rock = (x, y, s, [body, top]) => at(x, y, `<path d="M-46 0C-50 -24 -30 -42 -2 -42C28 -42 50 -24 46 0Z" fill="${body}"/><path d="M-30 -24C-24 -36 -12 -42 -2 -42C16 -42 30 -36 36 -26C20 -32 -10 -32 -30 -24Z" fill="${top}"/>`, ` scale(${s})`);
const steam = (x, y, h, w, o) => `<path d="M${x} ${y}c${-w} ${-h / 6} ${w} ${-h / 3} 0 ${-h / 2}s${w} ${-h / 3} 0 ${-h / 2}" stroke-width="${Math.round(w * 0.5)}" opacity="${o}"/>`;
const bamboo = (x, lean, tone) => `<g fill="none" stroke="${tone}" stroke-width="15"><path d="M${x} 600L${x + lean} -10"/></g><g stroke="#0a2c33" stroke-width="4">${[80, 172, 268, 366, 466].map((y) => { const c = x + (lean * (600 - y)) / 610; return `<path d="M${(c - 9).toFixed(1)} ${y}h18"/>`; }).join('')}</g>`;
/** A crystal on its foot at (x, y), with a light, a middle and a dark side. */
const crystal = (x, y, w, h, turn, [light, main, dark]) => {
  const a = w / 2, p = (...n) => n.map(Math.round).join(' ');
  return at(x, y, `<path d="M${p(-a, 0)}L${p(-a, -h * 0.74)}L${p(-a * 0.1, -h)}L${p(a, -h * 0.68)}L${p(a, 0)}Z" fill="${main}"/><path d="M${p(-a, 0)}L${p(-a, -h * 0.74)}L${p(-a * 0.1, -h)}L${p(-a * 0.34, -h * 0.64)}L${p(-a * 0.34, 0)}Z" fill="${light}"/><path d="M${p(a, 0)}L${p(a, -h * 0.68)}L${p(-a * 0.1, -h)}L${p(a * 0.46, -h * 0.6)}L${p(a * 0.46, 0)}Z" fill="${dark}"/>`, ` rotate(${turn})`);
};
/** Merlons along the top of a straight wall. */
const merlons = (from, to, y, w, gap, h) => { let d = ''; for (let x = from; x + w <= to + 1; x += w + gap) d += `M${x} ${y}h${w}v${-h}h${-w}Z`; return d; };
const lit = (x, y, w, h) => `<path d="M${x} ${y}v${-(h - w / 2)}a${w / 2} ${w / 2} 0 0 1 ${w} 0v${h - w / 2}Z"/>`;
const pad = (x, y, s, flower) => at(x, y, `<ellipse rx="46" ry="15" fill="#31562b"/><path d="M0 0L30 -12A46 15 0 0 0 6 -15Z" fill="#17251a"/><path d="M-36 -5C-20 -11 -8 -12 0 -12" stroke="#7fae5a" stroke-width="3" fill="none" stroke-linecap="round"/>${flower ? '<path d="M-12 -6C-22 -16 -16 -24 -10 -20C-8 -30 2 -30 4 -20C12 -24 16 -14 6 -6Z" fill="#f3f6dc"/><path d="M-8 -8C-8 -14 2 -14 2 -8Z" fill="#ffd36a"/>' : ''}`, ` scale(${s})`);

// ---------------------------------------------------------------- what they do when they wake up

const after = (s, more = '') => ` style="--at:${s}s${more}"`;
/** Shoots up from its foot at (x, y). */
const rising = (x, y, s, inner) => `<g class="mm-rise"${after(s, `;transform-origin:${x}px ${y}px`)}>${inner}</g>`;
/** Is there from one moment to the next. */
const sudden = (x, y, s, inner) => `<g class="mm-flash"${after(s, `;transform-origin:${x}px ${y}px`)}>${inner}</g>`;
const geyser = (x, y, h, s) => rising(x, y, s, at(x, y, `<path d="M-40 0C-26 -300 -30 -560 -96 -700C-120 -752 -190 -760 -222 -704C-196 -812 -70 -834 0 -768C70 -834 196 -812 222 -704C190 -760 120 -752 96 -700C30 -560 26 -300 40 0Z" fill="#a8fff0" opacity=".8"/><path d="M-20 0C-10 -340 -14 -560 0 -730C14 -560 10 -340 20 0Z" fill="#fff"/><g fill="#d8fff8"><circle cx="-168" cy="-640" r="13"/><circle cx="176" cy="-650" r="11"/><circle cx="-226" cy="-590" r="9"/><circle cx="232" cy="-584" r="12"/><circle cx="-128" cy="-560" r="8"/><circle cx="140" cy="-548" r="9"/></g>`, ` scale(${h})`)) + `<ellipse class="mm-flash"${after(s, `;transform-origin:${x}px ${y}px`)} cx="${x}" cy="${y}" rx="${200 * h}" ry="${32 * h}" fill="#e9fffb" opacity=".7"/>`;
const glint = (x, y, s, r) => sudden(x, y, s, `<path d="M${x} ${y - r}Q${x + r * 0.1} ${y - r * 0.1} ${x + r} ${y}Q${x + r * 0.1} ${y + r * 0.1} ${x} ${y + r}Q${x - r * 0.1} ${y + r * 0.1} ${x - r} ${y}Q${x - r * 0.1} ${y - r * 0.1} ${x} ${y - r}Z" fill="#fff"/>`);
/** A window fires: a flash and its smoke. */
const shot = (x, y, s, size) => sudden(x, y, s, at(x, y, '<g fill="#dfe6f5" opacity=".62"><circle cx="-34" cy="-16" r="27"/><circle cx="32" cy="-24" r="30"/><circle cx="0" cy="-48" r="33"/><circle cx="-54" cy="12" r="18"/><circle cx="56" cy="8" r="19"/></g><path d="M0 -44L11 -15L42 -20L19 4L34 34L0 18L-34 34L-19 4L-42 -20L-11 -15Z" fill="#ffb13d"/><path d="M0 -24L7 -8L23 -10L11 3L17 18L0 10L-17 18L-11 3L-23 -10L-7 -8Z" fill="#fffbe0"/>', ` scale(${size})`));
/** Something in the dark looks at us. */
const eyes = (x, y, s, size) => sudden(x, y, s, at(x, y, '<ellipse rx="62" ry="40" fill="url(#mm-wisp)"/><g fill="#f4ffcf"><path d="M-36 -8Q-16 -17 -7 7Q-27 11 -36 -8ZM36 -8Q16 -17 7 7Q27 11 36 -8Z"/></g><path d="M-23 -10L-20 7M23 -10L20 7" stroke="#17251a" stroke-width="4.500" stroke-linecap="round"/>', ` scale(${size})`));

const HOT = ['#ff6d2b', '#ffd766'], flow = (d, w) => `<path d="${d}" stroke="${HOT[0]}" stroke-width="${w}"/><path d="${d}" stroke="${HOT[1]}" stroke-width="${Math.round(w * 0.36)}"/>`;
const DIM = ['#604299', '#442a83', '#2c1862'], ROSE = ['#d08fd0', '#93479f', '#582475'], BLUE = ['#94b6e4', '#5169bb', '#2d3988'], VIOLET = ['#b08edd', '#7046ba', '#3f2286'], LIT = ['#ffffff', '#f3ccff', '#c78af2'];

const SCENES = {
  springs: {
    light: '#8df3e6', sky: ['#05182a', '#0b3345', '#1b5f69', '#4b9790'], ground: ['#1c5861', '#113b46', '#071e28'], wall: ['#1b2f38', '#38545c'], edge: '#7fb9b4', field: '#5fe3d3', line: '#d8fff8',
    back: `<g fill="#dffcff">${dots(60, 11, 1.4)}</g>
<path d="M0 430C90 350 200 330 300 400C400 300 560 300 650 400C740 330 860 330 950 400C1040 300 1210 290 1310 390C1400 330 1520 330 1600 420V640H0Z" fill="#134252"/>
<path d="M560 110H1040V420H560Z" fill="#241f2c"/><g fill="#ffcf85" opacity=".6">${[584, 670, 860, 946].map((x) => `<path d="M${x} 138h70v64h-70z"/>`).join('')}</g><path d="M619 138v64M705 138v64M895 138v64M981 138v64M584 170h156M860 170h156" stroke="#5c3a30" stroke-width="5"/>
<path d="M726 44H874V74H726Z" fill="#2d2734"/><g fill="#ffcf85"><path d="M744 50h22v20h-22zM789 50h22v20h-22zM834 50h22v20h-22z"/></g>
<path d="M800 -8C824 20 866 36 926 40C914 54 898 58 880 58H720C702 58 686 54 674 40C734 36 776 20 800 -8Z" fill="#0d2734"/><path d="M674 40C734 36 776 20 800 -8C824 20 866 36 926 40" fill="none" stroke="#3c8f93" stroke-width="5"/>
<path d="M690 62H910C970 88 1060 102 1164 84C1146 112 1112 126 1072 126H528C488 126 454 112 436 84C540 102 630 88 690 62Z" fill="#0d2734"/><path d="M436 84C540 102 630 88 690 62H910C970 88 1060 102 1164 84" fill="none" stroke="#3c8f93" stroke-width="6"/>
<path d="M716 66C690 92 640 110 590 122M760 66C746 90 716 110 690 124M840 66C854 90 884 110 910 124M884 66C910 92 960 110 1010 122" fill="none" stroke="#2c6f77" stroke-width="4"/>
${both('<path d="M452 100V118" stroke="#0a2230" stroke-width="4"/><circle cx="452" cy="138" r="44" fill="url(#mm-warm)"/><ellipse cx="452" cy="138" rx="17" ry="20" fill="#ffb562"/><path d="M442 119h20M442 157h20" stroke="#5c3a30" stroke-width="5"/>')}
<path d="M0 500C140 430 260 430 380 490C520 420 660 440 760 500C880 430 1040 430 1180 500C1300 430 1460 430 1600 500V640H0Z" fill="#0d3040"/>
${both(bamboo(46, 14, '#1f6e5a') + bamboo(84, -10, '#2b8a69') + bamboo(124, 12, '#195a4e') + '<g fill="#2f9470"><path d="M60 120C100 96 140 100 168 122C130 134 92 136 60 120ZM76 232C112 196 154 196 184 212C150 236 112 246 76 232ZM118 60C140 26 176 18 204 26C184 54 154 70 118 60ZM54 330C20 312 4 290 -4 262C30 272 54 296 54 330Z"/></g>')}
<g fill="none" stroke="#e9fffb" stroke-linecap="round">${steam(250, 560, 420, 60, 0.13)}${steam(330, 590, 520, 44, 0.12)}${steam(400, 560, 380, 70, 0.1)}${steam(612, 250, 270, 40, 0.16)}${steam(990, 240, 260, 44, 0.16)}${steam(1200, 570, 420, 64, 0.12)}${steam(1290, 590, 500, 46, 0.13)}${steam(1380, 560, 360, 60, 0.1)}</g>`,
    defs: glow('mm-warm', '#ffb562', 0.55),
    front: `<ellipse cx="800" cy="770" rx="700" ry="106" fill="#46cdbf" opacity=".3"/><ellipse cx="800" cy="776" rx="540" ry="72" fill="#a8fff0" opacity=".16"/>
<g fill="none" stroke="#d8fff8" stroke-linecap="round" stroke-width="5" opacity=".34"><path d="M330 742C370 734 410 734 450 742M560 832C610 842 660 842 700 832M930 728C970 720 1010 720 1050 728M1150 812C1200 820 1240 818 1280 810M640 716C666 711 690 711 712 716"/></g>
${[[70, 700, 1.3], [176, 690, 0.8], [30, 790, 1.5], [120, 838, 1], [330, 880, 1.1], [448, 896, 0.8], [600, 902, 0.9]].map(([x, y, s]) => both(rock(x, y, s, ['#29424c', '#5d7f86']))).join('')}
<g fill="none" stroke="#e9fffb" stroke-linecap="round">${steam(640, 860, 230, 34, 0.12)}${steam(960, 850, 220, 36, 0.12)}${steam(800, 890, 190, 30, 0.1)}</g>`,
    wake: ['', geyser(360, 740, 0.62, 0.16) + geyser(1240, 740, 0.62, 0.16) + geyser(800, 806, 1, 0)],
    awakes: { sound: 'splash', from: [800, 90], sparks: { n: 34, colors: ['#ffffff', '#a8fff0', '#5fe3d3'], shape: 'drop', angle: [-2.9, -0.2], speed: [160, 720], size: [6, 15], spread: 60, gravity: 900, life: [900, 1500], drag: 0.6 } },
  },

  lava: {
    light: '#ffb15e', sky: ['#14060f', '#2c0b19', '#64181f', '#b8432a'], ground: ['#43202a', '#280f18', '#11060c'], wall: ['#1d0b14', '#4a1f26'], edge: '#ff8a4a', field: '#ff7a35', line: '#ffc79a',
    defs: glow('mm-fire', '#ff7a2e', 0.75),
    back: `<ellipse cx="800" cy="80" rx="620" ry="260" fill="url(#mm-fire)"/>
${both('<path d="M0 0H560C552 34 512 52 470 44C444 84 372 90 330 62C290 104 200 104 160 68C110 100 34 92 0 66Z" fill="#241019"/><path d="M560 0C552 34 512 52 470 44C444 84 372 90 330 62C290 104 200 104 160 68C110 100 34 92 0 66" fill="none" stroke="#8d3427" stroke-width="5" opacity=".8"/>')}
<path d="M0 330L70 250L120 316L196 270L270 390L340 366L430 500V640H0ZM1600 310L1536 238L1470 330L1404 286L1330 400L1262 372L1170 500V640H1600Z" fill="#35121d"/>
<path d="M120 600C330 510 430 290 500 70C560 57 660 53 800 53S1040 57 1100 70C1170 290 1270 510 1480 600Z" fill="#ff8a3c"/><path d="M540 71C620 63 700 60 800 60S980 63 1060 71Z" fill="${HOT[1]}"/>
<path d="M120 600C330 510 430 290 500 70L540 86L574 72L640 78L700 71L800 77L900 71L960 79L1026 72L1060 86L1100 70C1170 290 1270 510 1480 600Z" fill="#220b16"/><path d="M500 70L540 86L574 72L700 250L640 600H300C400 480 460 250 500 70Z" fill="#301020"/>
<g fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".72">${flow('M548 84C552 140 520 200 516 260C510 330 450 390 430 520', 16)}${flow('M1052 84C1046 150 1082 210 1086 270C1092 340 1140 400 1160 520', 16)}${flow('M736 78C742 124 722 160 728 210', 14)}${flow('M950 80C942 130 964 170 956 220', 14)}</g>
<g fill="#ffa552"><path d="M668 40C664 30 672 24 676 14C684 24 688 34 682 42C678 46 672 46 668 40ZM760 34C756 22 766 14 770 2C780 14 784 26 776 36C772 40 764 40 760 34ZM918 36C914 26 922 20 926 10C934 20 938 30 932 38C928 42 922 42 918 36Z"/><circle cx="716" cy="22" r="4"/><circle cx="838" cy="20" r="5"/><circle cx="884" cy="42" r="4"/><circle cx="620" cy="34" r="4"/><circle cx="982" cy="30" r="4"/></g>
<g fill="#ffbf70">${dots(80, 23, 1.9, 620)}</g>
<path d="M0 452L60 400L118 470L190 436L262 520L330 500L420 580V640H0ZM1600 440L1540 396L1478 468L1410 430L1340 520L1268 498L1180 580V640H1600Z" fill="#17070f"/>`,
    front: `<g fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".8">${flow('M-10 716L70 700L128 724L210 706L262 736L356 724', 9)}${flow('M128 724L150 772L96 812L120 870', 7)}${flow('M1610 704L1530 716L1476 694L1392 722L1330 706L1250 730', 9)}${flow('M1476 694L1462 760L1516 806L1496 880', 7)}${flow('M560 884L620 862L664 880L742 858L800 884L874 860L930 884L1010 866', 7)}${flow('M664 880L650 840L690 820', 5)}</g>
<g fill="#17070f">${[[40, 900, 1.5], [420, 902, 1.2], [1186, 902, 1.2], [1566, 900, 1.5]].map(([x, y, s]) => rock(x, y, s, ['#1a0a12', '#5a2529'])).join('')}</g>`,
    wake: [`<ellipse cx="800" cy="70" rx="980" ry="560" fill="url(#mm-fire)"/>${rising(800, 90, 0, '<path d="M690 74C700 20 660 -30 640 -90H960C940 -30 900 20 910 74Z" fill="#ff6d2b"/><path d="M738 74C746 20 728 -30 716 -90H884C872 -30 854 20 862 74Z" fill="#ffd766"/><path d="M780 74C784 20 776 -30 772 -90H828C824 -30 816 20 820 74Z" fill="#fffbe0"/>')}
<g class="mm-pour" fill="none" stroke-linecap="round">${both(flow('M760 60C730 -90 640 -60 600 250', 20) + flow('M740 60C690 -160 500 -90 440 330', 26) + flow('M720 60C640 -210 330 -110 250 420', 22) + flow('M780 60C764 -30 716 -30 700 200', 14))}</g>`, ''],
    awakes: { sound: 'thump', from: [800, 50], sparks: { n: 34, colors: [...HOT, '#fffbe0'], shape: ['flame', 'dot'], angle: [-3, -0.14], speed: [200, 900], size: [7, 19], spread: 70, gravity: 900, life: [900, 1700], drag: 0.5, turn: true } },
  },

  castle: {
    light: '#c0d2f8', sky: ['#0a1025', '#1a2850', '#3b5487', '#7f94bf'], ground: ['#465877', '#2b3a59', '#141c33'], wall: ['#2a3657', '#55688f'], edge: '#a9bbdc', field: '#93abd6', line: '#dbe7ff',
    back: `<g fill="#fff">${dots(80, 11, 1.4)}</g>
<path d="M0 470L130 380L240 440L380 330L520 450L1080 450L1170 390L1300 460L1430 350L1600 450V640H0Z" fill="#23315a"/>
${both(`<path d="M0 392H420V640H0Z${merlons(4, 420, 392, 34, 24, 28)}" fill="#33446e"/><path d="M50 214H176V640H50Z${merlons(38, 190, 214, 30, 11, 30)}M38 214H188V236H38Z" fill="#3d507d"/><path d="M146 236H176V640H146Z" fill="#2c3b62"/><g fill="#ffd27a">${lit(96, 330, 26, 50)}${lit(300, 480, 20, 40)}</g>`)}
<path d="M560 96H1040V640H560Z${merlons(580, 1022, 96, 32, 19, 26)}" fill="#405482"/><path d="M560 112H1040V120H560Z" fill="#2c3b62"/>
<path d="M690 40H800V130H690Z${merlons(690, 800, 40, 26, 16, 24)}" fill="#4d639a"/><path d="M776 40H800V130H776Z" fill="#33446e"/>
<g fill="#ffd27a">${lit(730, 76, 24, 30)}<g opacity=".65">${[606, 680, 896, 970].map((x) => lit(x, 176, 24, 40)).join('')}</g></g>
${both(`<path d="M480 104H568V640H480Z" fill="#4d639a"/><path d="M542 104H568V640H542Z" fill="#33446e"/><path d="M462 112L524 40L586 112Z" fill="#232c55"/><path d="M462 112L524 40L540 112Z" fill="#3a4a80"/><path d="M524 42V8" stroke="#1b2444" stroke-width="5"/><path d="M526 8L564 18L526 29Z" fill="#ffd36a"/><g fill="#ffd27a">${lit(500, 152, 22, 34)}</g>`)}
<path d="M0 520${Array.from({ length: 27 }, (_, i) => { const t = i / 27, x = 1200 * t * (1 - t) ** 2 + 3600 * t * t * (1 - t) + 1600 * t ** 3, y = 522 + 192 * t * (1 - t); return `M${Math.round(x)} ${Math.round(y)}h34v-24h-34Z`; }).join('')}" fill="#55688f"/>`,
    front: `<g fill="none" stroke="#101830" stroke-opacity=".42" stroke-width="5"><path d="M0 664C400 694 1200 694 1600 664M0 724C400 752 1200 752 1600 724M0 800C400 826 1200 826 1600 800"/><path d="M${[60, 300, 520, 700, 900, 1080, 1300, 1540].map((x) => `${Math.round(800 + (x - 800) * 0.94)} 632L${x} 686`).join('M')}M${[-60, 180, 400, 610, 800, 990, 1200, 1420, 1660].map((x) => `${Math.round(800 + (x - 800) * 0.93)} 690L${x} 746`).join('M')}M${[40, 270, 500, 700, 900, 1100, 1330, 1560].map((x) => `${Math.round(800 + (x - 800) * 0.93)} 746L${x} 820`).join('M')}M${[-140, 130, 370, 590, 800, 1010, 1230, 1470, 1740].map((x) => `${Math.round(800 + (x - 800) * 0.92)} 820L${x} 900`).join('M')}"/></g>
<path d="M800 726L842 740V768C842 792 824 806 800 816C776 806 758 792 758 768V740Z" fill="#c0d2f8" opacity=".16"/>`,
    wake: [[[618, 150, 0, 1.5], [982, 150, 0.12, 1.5], [742, 62, 0.24, 1.2], [908, 150, 0.36, 1.2], [692, 150, 0.46, 1.2], [511, 136, 0.3, 1.3], [1089, 136, 0.18, 1.3], [109, 300, 0.08, 1.6], [1491, 300, 0.26, 1.6], [310, 456, 0.4, 1.4], [1290, 456, 0.5, 1.4]].map((x) => shot(...x)).join(''), ''],
    awakes: { sound: 'thump', from: [800, 150], sparks: { n: 24, colors: ['#ffb13d', '#fffbe0', '#dfe6f5'], shape: ['rock', 'dot'], angle: [-3, -0.14], speed: [220, 860], size: [6, 16], spread: 300, gravity: 1000, life: [900, 1500], drag: 0.5 } },
  },

  crystals: {
    light: '#e0b3ff', sky: ['#110624', '#2a1154', '#5a2894', '#ab5cc4'], ground: ['#4b2d80', '#2c1955', '#140c2d'], wall: ['#271350', '#573090'], edge: '#d9a6ff', field: '#c58cff', line: '#ecd6ff',
    back: `<g fill="#f6e6ff">${dots(80, 17, 1.4)}</g>
<path d="M0 420L70 360L120 410L200 300L260 380L330 340L420 460L520 380L600 450L700 360L790 440L880 350L960 440L1060 370L1150 450L1250 330L1330 410L1420 290L1500 390L1560 340L1600 400V640H0Z" fill="#371a6b"/>
${crystal(800, 620, 150, 610, 0, DIM)}${crystal(640, 620, 92, 520, -5, DIM)}${crystal(960, 620, 92, 530, 5, DIM)}${crystal(566, 620, 104, 592, -4, VIOLET)}${crystal(1034, 620, 104, 584, 4, VIOLET)}
${crystal(20, 600, 90, 380, -13, VIOLET)}${crystal(72, 606, 104, 520, -5, ROSE)}${crystal(150, 606, 78, 330, 9, BLUE)}${crystal(338, 606, 74, 300, -9, BLUE)}${crystal(404, 606, 96, 470, 3, VIOLET)}${crystal(462, 606, 62, 270, 14, ROSE)}
${crystal(1580, 600, 90, 400, 13, BLUE)}${crystal(1528, 606, 104, 500, 5, VIOLET)}${crystal(1450, 606, 78, 320, -10, ROSE)}${crystal(1262, 606, 74, 290, 9, ROSE)}${crystal(1196, 606, 96, 480, -3, BLUE)}${crystal(1138, 606, 62, 260, -13, VIOLET)}
<g fill="#cda2ff">${[[486, 40, 12], [700, 30, 10], [906, 34, 11], [1112, 46, 13], [300, 70, 14], [1290, 74, 13], [222, 190, 10], [1392, 180, 11]].map(([x, y, s]) => `<path d="M${x} ${y - s * 1.5}L${x + s} ${y}L${x} ${y + s * 1.5}L${x - s} ${y}Z"/>`).join('')}</g>`,
    front: `<g fill="#fff" opacity=".05"><path d="M0 640L210 700L90 820L0 780ZM320 660L560 690L470 800ZM620 880L760 820L880 900H640ZM1000 690L1240 660L1130 790ZM1600 640L1400 710L1500 830L1600 770ZM940 850L1080 830L1120 900H980Z"/></g>
${crystal(26, 780, 60, 130, -12, ROSE)}${crystal(78, 790, 44, 84, 10, VIOLET)}${crystal(1572, 784, 60, 140, 12, BLUE)}${crystal(1520, 794, 44, 80, -9, VIOLET)}${crystal(420, 912, 60, 110, -8, BLUE)}${crystal(466, 916, 42, 74, 12, VIOLET)}${crystal(1180, 912, 60, 104, 8, ROSE)}${crystal(1134, 916, 42, 70, -12, VIOLET)}${crystal(596, 912, 40, 66, -10, DIM)}${crystal(1004, 912, 40, 66, 10, DIM)}`,
    wake: [`${rising(800, 620, 0, '<g fill="#f6dcff" opacity=".3"><path d="M740 620L640 -40H960L860 620ZM600 620L420 -40H590L660 620ZM1000 620L1180 -40H1010L940 620ZM420 620L150 -40H350L480 620ZM1180 620L1450 -40H1250L1120 620Z"/></g>')}${sudden(800, 620, 0, crystal(640, 620, 92, 520, -5, LIT) + crystal(960, 620, 92, 530, 5, LIT) + crystal(800, 620, 150, 610, 0, LIT))}${sudden(800, 620, 0.14, crystal(566, 620, 104, 592, -4, LIT) + crystal(1034, 620, 104, 584, 4, LIT))}${sudden(800, 620, 0.26, crystal(404, 606, 96, 470, 3, LIT) + crystal(1196, 606, 96, 480, -3, LIT))}${sudden(800, 620, 0.38, crystal(72, 606, 104, 520, -5, LIT) + crystal(1528, 606, 104, 500, 5, LIT))}`,
      [[790, 40, 0.1, 110], [604, 100, 0.22, 74], [1000, 96, 0.3, 74], [428, 142, 0.36, 60], [1172, 134, 0.42, 60], [30, 96, 0.5, 60], [1570, 112, 0.5, 60]].map((x) => glint(...x)).join('')],
    awakes: { sound: 'ice', from: [800, 200], sparks: { n: 30, colors: ['#ffffff', '#f3ccff', '#c78af2'], shape: ['shard', 'star'], speed: [120, 820], size: [6, 16], spread: 260, gravity: 160, life: [800, 1500], drag: 1.2 } },
  },

  aurora: {
    light: '#9dffd2', sky: ['#040a1b', '#07203a', '#0e3b57', '#2c6a80'], ground: ['#527c9b', '#2e5271', '#132840'], wall: ['#1c3a55', '#6a98b5'], edge: '#e3f6ff', field: '#7dffd0', line: '#f0fbff',
    defs: [['a', '#35d98f', 0.5], ['b', '#35a8d8', 0.45], ['c', '#a873e0', 0.4]].map(([k, c, o]) => `<linearGradient id="mm-veil-${k}" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity="0"/><stop offset=".8" stop-color="${c}" stop-opacity="${o}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient>`).join('') + [['a', '#7dffd0'], ['b', '#8fe9ff'], ['c', '#e7b0ff']].map(([k, c]) => `<linearGradient id="mm-ray-${k}" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity="0"/><stop offset=".72" stop-color="${c}" stop-opacity=".6"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient>`).join(''),
    back: `<g fill="#fff">${dots(110, 11, 1.4)}</g>
<path d="M-20 -40C160 -110 330 10 520 -30S860 -100 1040 -30S1400 10 1620 -70V170C1420 250 1300 150 1080 190S760 130 560 210S180 140 -20 220Z" fill="url(#mm-veil-c)"/>
<path d="M-20 60C140 0 300 110 470 70S700 0 830 50S1120 130 1290 60S1500 0 1620 70V330C1500 260 1400 350 1260 330S960 260 800 310S560 390 420 350S140 260 -20 340Z" fill="url(#mm-veil-b)"/>
<path d="M-20 -70C120 -110 260 -20 420 -60S700 -120 860 -70S1180 -10 1330 -60S1540 -100 1620 -60V130C1500 190 1360 90 1220 130S940 60 780 110S480 190 340 140S100 110 -20 160Z" fill="url(#mm-veil-a)"/>
<g stroke="#b5ffdc" stroke-width="7" opacity=".12">${many(34, 41, (r, i) => { const x = Math.round(20 + i * 47 + r() * 22), y = 20 + Math.round(r() * 60); return `<path d="M${x} ${y}V${y + 50 + Math.round(r() * 80)}"/>`; })}</g>
<path d="M0 520L130 380L240 470L380 310L520 460L640 380L760 480L900 350L1040 470L1170 390L1300 480L1430 330L1600 470V640H0Z" fill="#1b3f60"/>
<path d="M380 310L436 366L404 384L370 360L336 372ZM130 380L176 418L146 432L116 414L94 416ZM900 350L942 388L912 402L884 384L866 386ZM1170 390L1212 422L1180 434L1152 418L1130 420ZM1430 330L1486 380L1448 398L1412 376L1390 378Z" fill="#dff1fa" opacity=".85"/>
<path d="${firs(560, 46, 5)}" fill="#123149"/><path d="${firs(590, 66, 9)}" fill="#0b2236"/>`,
    front: `<ellipse cx="800" cy="762" rx="620" ry="70" fill="#7dffd0" opacity=".12"/>
<g fill="none" stroke="#f0fbff" stroke-linecap="round" stroke-linejoin="round" stroke-width="4" opacity=".3"><path d="M250 700L330 722L372 708L430 730M330 722L316 752M1350 700L1262 726L1210 712L1160 736M1262 726L1284 760M620 858L690 842L734 856M980 862L914 844L872 858"/></g>
${both('<path d="M-10 910V770C50 742 130 752 190 800S330 868 420 910Z" fill="#8fb6ce" opacity=".6"/><path d="M-10 770C50 742 130 752 190 800C230 830 270 846 306 862C230 848 170 836 120 806C80 784 30 780 -10 792Z" fill="#e6f5fd" opacity=".75"/>')}
<path d="M540 910C590 876 660 880 720 910ZM880 910C930 880 1010 876 1060 910Z" fill="#8fb6ce" opacity=".5"/>
<g fill="#fff">${dots(70, 57, 2.1, 900)}</g>`,
    wake: [`<g transform="translate(0 40)"><path d="M-20 -40C160 -110 330 10 520 -30S860 -100 1040 -30S1400 10 1620 -70V230C1420 310 1300 210 1080 250S760 190 560 270S180 200 -20 280Z" fill="url(#mm-veil-c)"/><path d="M-20 -70C120 -110 260 -20 420 -60S700 -120 860 -70S1180 -10 1330 -60S1540 -100 1620 -60V190C1500 250 1360 150 1220 190S940 120 780 170S480 250 340 200S100 170 -20 220Z" fill="url(#mm-veil-a)"/><path d="M-20 60C140 0 300 110 470 70S700 0 830 50S1120 130 1290 60S1500 0 1620 70V390C1500 320 1400 410 1260 390S960 320 800 370S560 450 420 410S140 320 -20 400Z" fill="url(#mm-veil-a)"/></g>
${many(30, 73, (r, i) => { const x = Math.round(i * 54 + r() * 30 - 20), w = Math.round(44 + r() * 60), h = Math.round(300 + r() * 190); return `<g class="mm-rise"${after((r() * 0.4).toFixed(2), `;transform-origin:${x}px ${h}px`)}><path d="M${x} -60h${w}L${x + w + 16} ${h}h${-w - 32}Z" fill="url(#mm-ray-${'abc'[i % 3]})"/></g>`; })}`,
      `<g class="mm-fall" fill="none" stroke-linecap="round" stroke="#fff">${[[760, 30, 0], [990, 60, 0.3], [640, 90, 0.5], [430, 40, 0.15], [1330, 50, 0.4], [1130, 20, 0.6], [240, 90, 0.7]].map(([x, y, s]) => `<g${after(s)}><path d="M${x} ${y}l-190 126" stroke-width="5" opacity=".6"/><path d="M${x - 176} ${y + 117}l-14 9" stroke-width="13"/></g>`).join('')}</g>`],
    awakes: { sound: 'cosmos', from: [800, 160], sparks: { n: 30, colors: ['#7dffd0', '#8fe9ff', '#e7b0ff', '#ffffff'], shape: 'star', speed: [100, 760], size: [6, 16], spread: 420, gravity: 260, life: [900, 1600], drag: 1 } },
  },

  swamp: {
    light: '#d2f08c', sky: ['#0a130e', '#18291b', '#354a2a', '#7e8a44'], ground: ['#33472b', '#1d2d1e', '#0a130f'], wall: ['#16241a', '#3f5531'], edge: '#8fa95a', field: '#a4c46a', line: '#e0f2b4',
    defs: glow('mm-haze', '#c7d873', 0.34) + glow('mm-wisp', '#d9ff8f', 0.6),
    back: `<ellipse cx="800" cy="400" rx="900" ry="300" fill="url(#mm-haze)"/>
<g fill="#24381f">${[[250, 1], [366, 0.7], [520, 1.1], [650, 0.6], [930, 0.7], [1080, 1.1], [1226, 0.7], [1360, 1]].map(([x, s]) => `<path d="M${x - 16 * s} 620C${x - 10 * s} 400 ${x - 18 * s} 200 ${x - 6 * s} -10H${x + 8 * s}C${x + 16 * s} 200 ${x + 8 * s} 400 ${x + 22 * s} 620Z"/>`).join('')}</g>
<g fill="#dff0b0" opacity=".1"><ellipse cx="380" cy="380" rx="420" ry="26"/><ellipse cx="1210" cy="330" rx="440" ry="24"/><ellipse cx="800" cy="470" rx="620" ry="30"/><ellipse cx="800" cy="120" rx="330" ry="16"/></g>
${both(`<path d="M20 640C62 500 44 360 76 240C92 170 70 90 26 -10H134C152 50 160 96 152 134C236 78 330 54 440 66C540 78 612 56 668 14C652 72 566 104 452 98C340 90 250 116 172 200C152 300 170 480 236 640Z" fill="#0c1710"/><path d="M400 70C450 40 470 20 480 -10H500C498 26 480 52 446 78ZM250 100C262 60 250 30 236 -10H262C280 30 286 64 280 96Z" fill="#0c1710"/>
<g fill="none" stroke="#3d5e2c" stroke-width="8" stroke-linecap="round"><path d="M196 178v74M224 146v118M254 122v62M290 106v96M330 96v58M372 92v88M414 94v54M456 98v84M498 98v46M536 96v70M566 90v52M600 78v26"/></g><g fill="none" stroke="#5f8a3e" stroke-width="4" stroke-linecap="round"><path d="M210 160v60M272 112v88M350 94v80M434 96v50M516 98v62M584 84v30"/></g>`)}
${[[330, 300], [442, 176], [612, 168], [742, 70], [930, 96], [988, 160], [1166, 200], [1290, 330], [1420, 250], [198, 420]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="26" fill="url(#mm-wisp)"/><circle cx="${x}" cy="${y}" r="4.500" fill="#f4ffcf"/>`).join('')}
<g fill="#dff0b0" opacity=".12"><ellipse cx="260" cy="540" rx="430" ry="28"/><ellipse cx="1340" cy="530" rx="430" ry="28"/></g>`,
    front: `<g fill="none" stroke="#e0f2b4" stroke-linecap="round" stroke-width="5" opacity=".2"><path d="M250 730C300 722 350 722 400 730M1180 720C1230 712 1290 712 1340 720M560 712C590 707 620 707 650 712M930 830C980 838 1030 838 1070 830M640 846C680 853 720 853 756 846"/></g>
${pad(210, 800, 1.3, true)}${pad(330, 842, 1)}${pad(520, 868, 1.2)}${pad(640, 884, 0.9, true)}${pad(900, 878, 1)}${pad(1010, 852, 0.8)}${pad(1130, 876, 1.3, true)}${pad(1310, 830, 1)}${pad(1420, 790, 1.2)}${pad(470, 706, 0.7)}${pad(1120, 700, 0.7)}
${both('<g fill="none" stroke="#24391f" stroke-width="8" stroke-linecap="round"><path d="M20 910C24 820 14 740 30 670M52 910C50 840 66 780 58 700M86 910C92 860 84 800 102 740M120 910C118 870 132 830 128 780"/></g><g fill="#7a5530"><rect x="23" y="640" width="14" height="50" rx="7"/><rect x="51" y="676" width="14" height="46" rx="7"/><rect x="96" y="716" width="14" height="44" rx="7"/></g>')}
<circle cx="700" cy="700" r="24" fill="url(#mm-wisp)"/><circle cx="700" cy="700" r="4" fill="#f4ffcf"/><circle cx="926" cy="668" r="24" fill="url(#mm-wisp)"/><circle cx="926" cy="668" r="4" fill="#f4ffcf"/>`,
    wake: [[[800, 70, 0, 1.5], [636, 210, 0.16, 1.1], [968, 230, 0.28, 1.1], [430, 210, 0.2, 1.5], [1178, 180, 0.36, 1.4], [240, 330, 0.44, 1.7], [1390, 360, 0.1, 1.7], [90, 190, 0.3, 1.2], [1520, 200, 0.5, 1.2]].map((x) => eyes(...x)).join(''),
      `<g fill="#dcebb4"><g class="mm-drift"${after(0, ';--way:-420px')}><ellipse cx="380" cy="610" rx="640" ry="70" opacity=".34"/><ellipse cx="560" cy="806" rx="760" ry="86" opacity=".4"/></g><g class="mm-drift"${after(0, ';--way:420px')}><ellipse cx="1220" cy="670" rx="660" ry="76" opacity=".34"/><ellipse cx="1080" cy="880" rx="780" ry="84" opacity=".42"/></g></g>${eyes(706, 716, 0.4, 1.2)}${eyes(900, 806, 0.52, 1.4)}`],
    awakes: { sound: 'bass', from: [800, 520], sparks: { n: 26, colors: ['#f4ffcf', '#d2f08c', '#8fa95a'], shape: 'dot', angle: [-3, -0.14], speed: [60, 460], size: [5, 13], spread: 460, gravity: -160, life: [900, 1700], drag: 0.8, line: false } },
  },
};

export const sceneSVG = (id) => (isArena(id) ? draw(SCENES[id]) : '');
/** The colour an arena is lit in: for its sign, its name and the moment when it gives its reward. */
export const lightOf = (id) => (isArena(id) ? SCENES[id].light : '#fff');
/** The moment an arena wakes up: a sound, and sparks for fx.js, with the place in the picture they come from and their speed and size in it. */
export const awakening = (id) => SCENES[id].awakes;
