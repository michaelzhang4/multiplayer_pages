// The pages of "How to play": one for each instrument, drawn with the instruments themselves. What changes on a page swings from its
// old place to the new one again and again (.lp-g-was, .lp-g-dash, .lp-g-go in style.css); without motion the new place is what you see.
import { arrow, cross, frame, label, picture, pointer, tick } from '../../core/guide-art.js';
import { CARD_ICONS, CLOUDS, TILT_STEP, airportSVG, axisDialSVG, cupSVG, curveSVG, dropSVG, fanSVG, gearSVG, leverSVG, pipsSVG, planeTopSVG, polar, rerollSVG, skyDieSVG, speedAngle, speedDialSVG, speedMarks, towerSVG, wavesSVG, wingSVG, yokeSVG } from './art.js';

const PANEL = '#1b2236', AMBER = '#ffc65c', PAPER = '#f5f0e6', INK = '#1a1c27';
const r1 = (v) => Math.round(v * 10) / 10;
const css = (o) => `style="${Object.entries(o).map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${v}`).join(';')}"`;
const each = (list, fn) => list.map(fn).join('');

// ---------------------------------------------------------------- pieces of the cockpit

/** One of the game's own drawings at x, y: its top left corner, or its middle for the round ones. */
const put = (svg, x, y, k = 1, cls = '') => svg.replace(/^<svg class="([^"]*)"[^>]*>/, (_, own) => `<g class="${own} ${cls}" transform="translate(${r1(x)} ${r1(y)}) scale(${k})">`).replace(/<\/svg>$/, '</g>');
const plate = (x, y, w, h, r = 14) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#262f49" stroke="#3b4668" stroke-width="2"/>`;
/** Another plane, with its middle at x, y. */
const plane = (x, y, size, color = PAPER) => `<g color="${color}">${put(planeTopSVG, x - size / 2, y - size / 2, size / 24)}</g>`;

/** A die as it lies in the tray, `s` wide. 0 is a die that shows nothing, and the traffic die ('sky') shows its plane then. */
const die = (x, y, s, value, role = 'pilot') => `<g class="lp-cut is-${role}" transform="translate(${r1(x)} ${r1(y)}) scale(${s / 100})"><rect class="top" x="1.500" y="1.500" width="97" height="97" rx="20"/>${value ? pipsSVG(value) : role === 'sky' ? put(skyDieSVG.replace('<svg', '<svg class=""'), 0, 0) : ''}</g>`;

/** A slot, `s` wide: with the numbers it takes, or its switch once that is on, or the die that lies in it. `sign`: a drawing on 100 x 100. */
function slot(x, y, s, { role = 'pilot', takes = '', on = false, value = 0, sign = '' } = {}) {
  return `<g class="lp-cell is-${role} ${on ? 'is-on' : ''}" transform="translate(${x} ${y}) scale(${s / 100})">${takes ? '<rect class="led" x="27" y="-17" width="46" height="9" rx="4.500"/>' : ''}
    <rect class="well" x="2" y="2" width="96" height="96" rx="${role === 'copilot' ? 33 : 20}"/>${sign}${on ? put(leverSVG, 8, 8, 2.1) : takes ? `<text class="print" x="50" y="65">${takes}</text>` : ''}</g>
    ${value ? die(x + s * .13, y + s * .13, s * .74, value, role === 'copilot' ? role : 'pilot') : ''}`;
}

const swing = (to, from) => `lp-g-was" ${css({ transform: to, '--was': from })}`;
function axis(x, y, k, tilt, was = tilt, curve = null) {
  return put(axisDialSVG(), x, y, k).replace(/data-tilt="(-?\d)"/g, (all, t) => `${all} data-sign="${!curve ? 'line' : curve.includes(Number(t)) ? 'go' : 'no'}"`).replace('class="pointer"', `class="pointer ${swing(`rotate(${tilt * TILT_STEP}deg)`, `rotate(${was * TILT_STEP}deg)`)}`).replace('class="ball"', `class="ball ${swing(`rotate(${-tilt * 11}deg)`, `rotate(${-was * 11}deg)`)}`);
}
/** The speed dial with this many switches on, and how it was just before. `final`: as it looks in the last round. `small`: without numbers. */
function dial(x, y, k, now, was = now) {
  const marks = ({ gear = 0, flaps = 0, brakes = 0, speed = null }) => speedMarks({ hold: 4 + gear, one: 8 + flaps, stop: brakes * 2, speed });
  const { zones, turns } = marks(now), old = marks(was);
  let svg = put(speedDialSVG(), x, y, k).replace(/class="dot" data-speed="(\d+)"/g, (all, v) => (v > 4 + (now.gear ?? 0) ? all.replace('dot', 'dot is-off') : all)).replace('y="8.500"></text>', `y="8.500">${now.speed ?? ''}</text>`);
  for (const [cls, dashes] of Object.entries(zones)) svg = svg.replaceAll(`class="zone ${cls}"`, `class="zone ${cls} lp-g-dash" ${css({ ...dashes, '--was': old.zones[cls].strokeDasharray, '--from': old.zones[cls].strokeDashoffset })}`);
  for (const [cls, deg] of Object.entries(turns)) svg = svg.replace(new RegExp(`class="((?:bug )?${cls})"`), (_, own) => `class="${own} ${swing(`rotate(${deg}deg)`, `rotate(${old.turns[cls]}deg)`)}`);
  if (now.small) svg = svg.replace(/<text.*?<\/text>/g, '');
  return now.final ? `<g class="is-final">${svg}</g>` : svg;
}
/** An arrow along the rim of the speed dial. */
const along = (x, y, k, from, to) => { const [[a, b], [c, d]] = [from, to].map((v) => polar(speedAngle(v), 80 * k)); return arrow(x + a, y + b, x + c, y + d, { bend: -.16 }); };

/** The strip with the spaces ahead. The first one is ours. `planes`: how many others in each. */
function strip(x, y, w, h, planes, { airport = -1, size = 26 } = {}) {
  const c = w / planes.length;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#0c101b"/>${airport < 0 ? '' : put(airportSVG, x + (airport + .5) * c - h * .62, y + h * .07, h * .031)}<path d="M${x} ${y}h${w}v${h}h${-w}z${each(planes.slice(1), (_, i) => `M${r1(x + (i + 1) * c)} ${y}v${h}`)}" fill="none" stroke="#38436b" stroke-width="2"/>
    ${each(planes, (count, i) => (count ? plane(x + (i + .5) * c + 4, y + h / 2 + 4, size) : ''))}${each(planes, (_, i) => (i < 6 ? label(x + i * c + 13, y + 22, i + 1, { color: i ? '#a9b4da' : AMBER }) : ''))}<rect x="${x + 1.5}" y="${y + 1.5}" width="${r1(c - 3)}" height="${h - 3}" rx="5" fill="none" stroke="${AMBER}" stroke-width="3.500"/>`;
}

const STARS = [[130, 88], [196, 12], [250, 84], [268, 24], [312, 60], [338, 18], [434, 92], [462, 30], [404, 120], [300, 100], [214, 96], [158, 118], [446, 150], [360, 128]];
const NIGHT = `<defs><linearGradient id="lp-g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1024"/><stop offset=".5" stop-color="#17214a"/><stop offset=".82" stop-color="#353a6c"/><stop offset="1" stop-color="#775a70"/></linearGradient></defs><rect width="480" height="212" fill="url(#lp-g-sky)"/>
  <path d="${each(STARS, ([x, y]) => `M${x} ${y}h0`)}" stroke="#e8ecff" stroke-width="2.600" stroke-linecap="round" opacity=".8"/><circle cx="392" cy="52" r="23" fill="${PAPER}"/><circle cx="385" cy="46" r="4.500" fill="#dcd7d4"/><circle cx="391" cy="60" r="3" fill="#dcd7d4"/>
  <path d="M100 212L150 184L188 204L236 176L290 206L340 182L392 208L436 188L480 204V270H100z" fill="#182040"/><path d="M0 211H480V270H0z" fill="#121a33"/>
  <g opacity=".9">${put(`<svg class="thing cloud">${CLOUDS[0]}</svg>`, 214, 148, .34)}${put(`<svg class="thing cloud">${CLOUDS[1]}</svg>`, 434, 116, .26)}</g><g class="thing" transform="translate(456 212) scale(1.05)">${towerSVG}</g>
  <path d="M366 214H480" stroke="#0a0e1a" stroke-width="8"/><path d="${each([...Array(9).keys()], (i) => `M${376 + i * 12.5} 212h0`)}" stroke="#fff4dc" stroke-width="5" stroke-linecap="round"/>`;

/** One row of the altimeter: whose colour stands there starts the round. */
const rung = (y, round) => `<text x="71" y="${y + 7}" text-anchor="end" font-size="20" font-weight="600" fill="#c3cbe6" style="font-family:var(--font-body)">${round < 6 ? `${6 - round}000` : 0}</text>${round % 2 ? `<rect x="82" y="${y - 6}" width="12" height="12" rx="3" fill="var(--copilot)"/>` : `<circle cx="88" cy="${y}" r="6.500" fill="var(--pilot)"/>`}`;

// ---------------------------------------------------------------- the pages

export default [
  {
    title: 'One plane, two pilots',
    text: 'You fly one plane together. Seven rounds take it from 6000 ft to 0: be at the airport by then, but never fly past it.',
    art: () => picture(`${NIGHT}<rect x="6" y="8" width="104" height="216" rx="10" fill="#0b1020" opacity=".86"/>${each([...Array(7).keys()], (i) => rung(29 + i * 29.5, i))}<g class="lp-g-go is-stepping" style="--to:translate(0,177px)">${frame(10, 15, 96, 28, AMBER, 7)}</g>${label(117, 35, 'Pilot starts', { size: 18, color: 'var(--pilot)', anchor: 'start' })}${label(117, 65, 'Co-pilot starts', { size: 18, color: 'var(--copilot)', anchor: 'start' })}
      ${strip(136, 232, 336, 34, Array(8).fill(0), { airport: 6 })}${cross(451, 249, .8)}${arrow(292, 58, 396, 191)}<g class="lp-g-go" style="--to:translate(120px,152px)"><g transform="rotate(52 276 37)">${plane(276, 37, 50, '#fff')}</g></g>`),
  },
  {
    title: 'Plan, roll, be silent',
    text: 'First plan together, without a word about dice. Then roll, be silent for the round, and take turns: drag a die onto a slot of your colour, or click it.',
    art: () => picture(`${plate(10, 8, 300, 128)}${plate(320, 8, 150, 128)}${label(26, 30, 'Pilot', { anchor: 'start' })}${label(336, 30, 'Co-pilot', { anchor: 'start' })}
      ${each(['1 2', '3 4', '5 6'], (takes, i) => slot(24 + i * 72, 52, 60, { takes }))}${slot(240, 52, 60)}${label(270, 90, 'any', { color: '#aab3d2' })}${slot(334, 52, 56, { role: 'copilot', takes: '2 3' })}${slot(402, 52, 56, { role: 'copilot', takes: '4 5' })}
      <rect x="10" y="150" width="300" height="112" rx="18" fill="#1c1a1d" stroke="${AMBER}" stroke-width="3" stroke-opacity=".8"/><rect x="320" y="150" width="150" height="112" rx="18" fill="#10151f" stroke="#35405f" stroke-width="3"/>
      ${each([6, 1, 4], (v, i) => die(100 + i * 69, 179, 54, v))}${each([0, 1, 2, 3], (i) => die(334 + i * 32, 214, 28, 0, 'copilot'))}
      <g transform="translate(395 180)"><path d="M-30 -20h60a9 9 0 0 1 9 9v20a9 9 0 0 1 -9 9h-34l-13 12v-12h-13a9 9 0 0 1 -9 -9v-20a9 9 0 0 1 9 -9z" fill="${PAPER}"/><g fill="${INK}"><circle cx="-15" r="4.500"/><circle r="4.500"/><circle cx="15" r="4.500"/></g>${cross(0, 0, 1.5)}</g>
      <rect x="20" y="170" width="72" height="72" rx="19" fill="none" stroke="${AMBER}" stroke-width="4"/>${arrow(64, 164, 116, 116, { bend: -.2 })}<g class="lp-g-go" style="--to:translate(83.100px,-75.700px) scale(.7655)">${die(27, 177, 58, 3)}</g>${pointer(150, 98)}`, PANEL),
  },
  {
    title: 'Axis',
    text: 'Both of you must place here every round: the plane tilts towards the higher die by the difference, and stays tilted. At a red cross it rolls over.',
    art: () => picture(`${plate(10, 10, 460, 250, 20)}${put(yokeSVG, 18, 76, 1.16)}${put(yokeSVG, 346, 76, 1.16)}${slot(38, 88, 76, { value: 2 })}${slot(366, 88, 76, { role: 'copilot', value: 4 })}
      ${axis(240, 132, 1.75, 2, 0)}${arrow(248, 16, 316, 42, { bend: .16 })}${label(240, 254, '4 − 2 = 2', { size: 24 })}`, PANEL),
  },
  {
    title: 'Engines',
    text: 'Both of you must place here every round, and the sum is your speed. On the dial, dots mean stay, one line one space ahead, two lines two.',
    art() {
      const samples = ['<g stroke="none"><circle cx="386" r="3.200"/><circle cx="402" r="3.200"/><circle cx="418" r="3.200"/></g>', '<path d="M382 0h40" stroke-width="5"/>', '<path d="M382 -4.500h40M382 4.500h40" stroke-width="4"/>'];
      return picture(`${plate(8, 10, 350, 250, 20)}${put(fanSVG, 48, 135, .86)}${put(fanSVG, 318, 135, .86)}${slot(18, 105, 60, { value: 3 })}${slot(288, 105, 60, { role: 'copilot', value: 4 })}${dial(183, 135, 1.48, { speed: 7 }, {})}
        ${each(samples, (sample, n) => { const y = 34 + n * 84, color = ['#8d99c8', PAPER, AMBER][n]; return `<g transform="translate(0 ${y})" fill="${color}" stroke="${color}" stroke-linecap="round">${sample}</g>${each([0, 1, 2], (i) => `<rect x="${370 + i * 34}" y="${y + 14}" width="32" height="32" rx="5" fill="#0c101b" stroke="#38436b" stroke-width="2"/>`)}${plane(386 + n * 34, y + 30, 24)}${n ? arrow(376, y + 30, 364 + n * 34, y + 30) : ''}`; })}`, PANEL);
    },
  },
  {
    title: 'Radio',
    text: 'Never leave a space while another plane is in it. The radio sends one away at the distance on the die, and 1 is your own space.',
    art: () => picture(`${strip(10, 44, 460, 86, [0, 0, 0, 1, 1], { airport: 4, size: 44 })}<g opacity=".3">${plane(244, 91, 44)}</g><g class="${swing('translate(292px,30px) rotate(-38deg)', 'translate(244px,91px)')}>${plane(0, 0, 44)}</g>
      ${plate(212, 152, 258, 108, 18)}<g class="lp-g-call">${put(wavesSVG, 341 - 90, 206 - 90, 3, 'lp-g-waves')}</g>${slot(305, 170, 72, { role: 'copilot', value: 3 })}${arrow(304, 176, 262, 116, { bend: .16 })}
      ${strip(12, 166, 176, 80, [1, 0], { size: 40 })}${arrow(84, 210, 154, 210)}${cross(102, 210, 1.2)}`, PANEL),
  },
  {
    title: 'Gear and flaps',
    text: 'Each gear switch moves the pilot\'s marker up, each flap the co-pilot\'s: you can fly faster without going further. Flaps go from left to right.',
    art: () => picture(`${plate(8, 10, 212, 118)}${plate(8, 142, 212, 118)}${label(114, 36, 'Gear')}${label(114, 168, 'Flaps')}${each(['1 2', '3 4', '5 6'], (takes, i) => slot(20 + i * 65, 58, 58, { takes, on: !i }))}${each(['1 2', '2 3', '4 5', '5 6'], (takes, i) => slot(16 + i * 50, 192, 47, { role: 'copilot', takes, on: !i }))}
      ${dial(352, 137, 1.48, { gear: 1, flaps: 1 }, {})}${along(352, 137, 1.48, 4.4, 5.7)}${along(352, 137, 1.48, 8.3, 9.6)}`, PANEL),
  },
  {
    title: 'Coffee and rerolls',
    text: 'Any die makes a coffee for either of you: it changes a die by one. A reroll lets you both roll any dice you still hold again, once.',
    art: () => picture(`${plate(8, 10, 226, 250, 18)}${plate(246, 10, 226, 250, 18)}
      ${slot(28, 22, 66, { role: 'both', value: 2 })}${arrow(108, 56, 146, 56)}${put(cupSVG, 158, 22, 2.5, 'is-full')}
      ${die(28, 117, 62, 4)}${each(['−', '+'], (sign, i) => `<rect x="${23 + i * 37}" y="194" width="35" height="34" rx="9" fill="#3d4a72"/><text x="${40.5 + i * 37}" y="219" text-anchor="middle" font-size="26" font-weight="700" fill="${PAPER}">${sign}</text>`)}${arrow(106, 148, 142, 148)}${put(cupSVG, 104, 92, 1.7, 'is-full')}${die(154, 117, 62, 5)}${pointer(86, 219)}
      <g transform="translate(359 62)"><circle r="40" fill="#3a4670" stroke="#5667a0" stroke-width="6"/><g color="${PAPER}">${put(rerollSVG, -25, -25, 2.1)}</g><circle cx="31" cy="-28" r="16" fill="${AMBER}"/><text x="31" y="-21" text-anchor="middle" font-size="20" font-weight="800" fill="${INK}">1</text></g>${pointer(368, 72)}
      ${die(268, 151, 62, 1)}${arrow(346, 182, 380, 182)}${die(390, 151, 62, 6)}`, PANEL),
  },
  {
    title: 'Safe landing',
    text: 'In the last round the brakes must hold: up to speed 2, 4 or 6. Gear and flaps must be out, the axis level and no plane left.',
    art() {
      const tiles = [
        `<g class="lp-status is-out">${put(gearSVG, 8, 2, .88).replaceAll('class="leg"', 'class="leg is-down"')}</g>`, `<g class="lp-status is-out">${put(wingSVG, 2, 10, .62).replace('class="flap"', `class="flap" ${css({ transform: 'rotate(44deg)' })}`)}</g>`,
        put(airportSVG, 6, 5, 1.62), axis(38, 28, .44, 0),
      ];
      return picture(`${plate(8, 10, 212, 118)}${label(114, 36, 'Brakes')}${each(['2', '4', '6'], (takes, i) => slot(20 + i * 65, 58, 58, { takes, on: i < 2 }))}${dial(352, 137, 1.48, { brakes: 2, speed: 4, final: true }, { brakes: 1 })}
        ${each(tiles, (body, i) => { const x = 8 + (i % 2) * 109, y = 138 + Math.floor(i / 2) * 64; return `${plate(x, y, 103, 58, 11)}<g transform="translate(${x} ${y})">${body}<g class="lp-g-pop" style="--i:${i}">${tick(84, 29, .8)}</g></g>`; })}`, PANEL);
    },
  },
  {
    title: 'On other flights',
    text: 'Traffic dice bring new planes, and you leave a curve only with the axis on an arrow. Point at anything else, or tap it: it says what it does.',
    art() {
      const go = [-1, 0], c = 92, number = (x, y, size, value, color = INK) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="750" fill="${color}" style="font-family:var(--font-display)">${value}</text>`;
      const token = (x, y, value, role = '') => `<rect x="${x}" y="${y}" width="28" height="36" rx="${role === 'copilot' ? 11 : 6}" fill="#f1ead9" ${role ? `stroke="var(--${role})" stroke-width="4"` : ''}/><path d="M${x + 9} ${y + 6}h10" stroke="${INK}" stroke-width="2.500" stroke-linecap="round" opacity=".4"/>${number(x + 14, y + 29, 22, value)}`;
      const extras = [
        ['Fuel', `${put(dropSVG, -35, -19, .95)}${number(18, 10, 27, 14, '#fff')}`],
        ['Intern', `${token(-31, -18, 5, 'pilot')}${token(3, -18, 2, 'copilot')}`],
        ['Wind', `<rect x="-33" y="-17" width="66" height="34" rx="9" fill="#0b0f1a"/>${number(-24, 6.5, 18, 1, '#7f8ab4')}${number(24, 6.5, 18, 3, '#7f8ab4')}<rect x="-15" y="-19" width="30" height="38" rx="9" fill="#0b0f1a" stroke="${AMBER}" stroke-width="3.500"/>${number(0, 7, 19, '+2', '#fff')}`],
        ['Ice', `${each(['pilot', 'both'], (role, i) => slot(-35 + i * 36, -18, 34, { role, sign: number(50, 70, 56, 3, i ? '#d9d2c2' : 'var(--pilot)') }))}`],
        ['Clock', `<rect x="-29" y="-18" width="58" height="36" rx="18" fill="#0a0d17" stroke="#56619a" stroke-width="2.500"/>${number(0, 9, 25, 42, '#fff')}`],
        ['Cards', `<g fill="#f6f0e2"><rect x="-27" y="-21" width="32" height="42" rx="7" transform="rotate(-9 -11 0)" opacity=".55"/><rect x="-10" y="-23" width="36" height="46" rx="8"/></g><g color="${INK}">${put(CARD_ICONS.together, -6, -14, 1.17)}</g>`],
      ];
      return picture(`${strip(10, 8, 460, 66, [0, 1, 0, 0, 0], { size: 36 })}${die(42, 14, 24, 0, 'sky')}<g transform="translate(26 57) scale(1.15)">${put(curveSVG(go), 0, 0)}</g>
        ${axis(56, 121, .74, -1, 2, go)}${tick(120, 121)}${die(206, 92, 64, 4, 'sky')}${arrow(278, 118, 326, 78, { bend: .22 })}<g class="lp-g-pop" style="--i:1">${plane(10 + c * 3.5 + 4, 45, 36)}</g>
        ${each(extras, ([name, body], i) => { const x = 7 + i * 78.2; return `${plate(x, 172, 75, 92, 13)}<g transform="translate(${r1(x + 37.5)} 208)">${body}</g>${label(x + 37.5, 254, name, { size: 18 })}`; })}`, PANEL);
    },
  },
];
